// Dynamic soundscape mixer (Web Audio). The UI sets a few high-level values —
// how intense each element is and where you are — and the engine turns them
// into layer volumes, gusts, thunder strikes and room acoustics.
//
// Signal graph:
//
//   outdoor layers (rain, wind, water) ─┐          ┌─> dry ─────────────┐
//   (gusty elements via filter + gain)  ├─> outdoor┤   (low-pass by     ├─> master ─> out
//   thunder strikes, outdoor effects ───┘   bus    └─> room / cave      │
//                                                      reverb sends ────┤
//   local layers (fire, crowd, rain on tent/window, cave drips) ───────┘  (not muffled)
//
// Sounds load when first needed: decoded audio is large (~1 MB per second of
// stereo), so a 25-minute library would take ~600 MB if loaded up front.

import {
    CONTEXTS,
    ELEMENT_KEYS,
    elementDef,
    elementFiles,
    evalCurve,
    type ContextKey,
    type Curve,
    type Effect,
    type ElementKey,
    type SoundscapeSettings,
} from './definitions'

const TICK_MS = 200

// iPhones route Web Audio like a ringtone: with the ringer switch on silent it
// plays nothing, and no error says so. Asking for the media ("playback")
// session makes it play like music. Safari 17+ has navigator.audioSession;
// before that, a silent <audio> element playing alongside does the same.
type AudioSessionNavigator = Navigator & { audioSession?: { type: string } }
let mediaUnlock: HTMLAudioElement | null = null
function playAsMedia() {
    const session = (navigator as AudioSessionNavigator).audioSession
    if (session) {
        session.type = 'playback'
        return
    }
    if (!mediaUnlock) {
        mediaUnlock = new Audio(silentWav())
        mediaUnlock.loop = true
        mediaUnlock.setAttribute('playsinline', '')
    }
    // Only needed on iOS; a refusal elsewhere changes nothing.
    mediaUnlock.play().catch(() => undefined)
}
function stopPlayingAsMedia() {
    mediaUnlock?.pause()
}
/** Half a second of 8 kHz, 8-bit mono silence, as a data URI. */
function silentWav() {
    const samples = 4000
    const bytes = new Uint8Array(44 + samples)
    const view = new DataView(bytes.buffer)
    const text = (at: number, t: string) => [...t].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)))
    text(0, 'RIFF')
    view.setUint32(4, 36 + samples, true)
    text(8, 'WAVEfmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true) // PCM
    view.setUint16(22, 1, true) // mono
    view.setUint32(24, 8000, true)
    view.setUint32(28, 8000, true)
    view.setUint16(32, 1, true)
    view.setUint16(34, 8, true)
    text(36, 'data')
    view.setUint32(40, samples, true)
    bytes.fill(128, 44) // 8-bit silence is the midpoint
    return 'data:audio/wav;base64,' + btoa(String.fromCharCode(...bytes))
}
const SMOOTH = 0.35 // seconds; time constant for slider changes
const CONTEXT_SMOOTH = 0.7 // walking into a cave takes a moment
// Switching to another soundscape (a scene pad, a scene's other ambience)
// crossfades over this many seconds, instead of following like a slider.
export const SWITCH_FADE = 3

// Every looping layer is levelled to this loudness before its curve applies,
// so curves describe the mix rather than how loud each recording happened to
// be (the quietest and loudest loops differ ~25x).
const LOOP_LEVEL = 0.03
// Effects are levelled to this, then scaled by their own `gain`.
const EFFECT_LEVEL = 0.05

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// Synthetic impulse response: decaying stereo noise. Good enough for a room or
// a cave without shipping IR files.
const makeImpulse = (ctx: AudioContext, seconds: number, decay: number) => {
    const length = Math.floor(ctx.sampleRate * seconds)
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch)
        for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay)
    }
    return buffer
}

// RMS level of each 50 ms window of a recording.
const windowRms = (buffer: AudioBuffer): number[] => {
    const data = buffer.getChannelData(0)
    const win = Math.floor(buffer.sampleRate * 0.05)
    const rms: number[] = []
    for (let i = 0; i + win < data.length; i += win) {
        let sum = 0
        for (let j = i; j < i + win; j++) sum += data[j] * data[j]
        rms.push(Math.sqrt(sum / win))
    }
    return rms
}

// Find where individual sounds start in a recording (thunder claps, howls),
// so they can be cut from it instead of playing the whole file.
const findOnsets = (buffer: AudioBuffer): number[] => {
    const rms = windowRms(buffer)
    const mean = rms.reduce((a, b) => a + b, 0) / rms.length
    const sd = Math.sqrt(rms.reduce((a, b) => a + (b - mean) ** 2, 0) / rms.length)
    const threshold = mean + 1.2 * sd
    const onsets: number[] = []
    let last = -Infinity
    for (let i = 1; i < rms.length; i++) {
        const t = i * 0.05
        if (rms[i] > threshold && rms[i - 1] <= threshold && t - last > 3) {
            onsets.push(Math.max(0, t - 0.15))
            last = t
        }
    }
    return onsets
}

// Typical level of the audible part of a recording: RMS of its louder half of
// 50 ms windows, so silent gaps between calls don't drag it down.
const loudness = (buffer: AudioBuffer): number => {
    const levels = windowRms(buffer).sort((a, b) => a - b)
    const loud = levels.slice(Math.floor(levels.length / 2))
    return loud.reduce((a, b) => a + b, 0) / Math.max(1, loud.length)
}

type LayerNode = { gain: GainNode; curve: Curve; level: number; where?: Partial<Record<ContextKey, number>> }

type ElementState = {
    status: 'loading' | 'ready'
    ready: Promise<void>
    layers: LayerNode[]
    // Gusty elements route through these; one chain per bus they feed.
    gustChains: { filter: BiquadFilterNode; gain: GainNode }[]
    gust: number
}

export class SoundscapeEngine {
    private ctx: AudioContext | null = null
    private buffers = new Map<string, AudioBuffer>()
    private loads = new Map<string, Promise<AudioBuffer>>()
    private sources: AudioBufferSourceNode[] = []
    private elements: Partial<Record<ElementKey, ElementState>> = {}
    private ambience = new Map<string, GainNode>()
    private nodes!: {
        master: GainNode
        outdoor: GainNode
        outdoorFilter: BiquadFilterNode
        local: GainNode
        roomSend: GainNode
        caveSend: GainNode
        localRoomSend: GainNode
        localCaveSend: GainNode
    }
    private settings: SoundscapeSettings
    private volume = 0.8
    private drift = Object.fromEntries(ELEMENT_KEYS.map((k) => [k, 0])) as Record<ElementKey, number>
    private nextStrike = Infinity
    // A crossfade in progress: until when, and its time constant. Every mix
    // update until then glides at least this slowly, the tick's included.
    private fade = { until: 0, smooth: 0 }
    private timer: number | undefined
    private onsetCache = new Map<string, number[]>()
    // Effects fired by hand that are still sounding, by effect key, so a lit
    // pad can stop its own sound.
    private manual = new Map<string, { src: AudioBufferSourceNode; env: GainNode }[]>()
    // Elements whose sounds failed to load; the rest of the mix plays on.
    private failed = new Set<ElementKey>()
    private loudnessCache = new Map<string, number>()

    // Called whenever the set of elements still loading changes, and when a
    // sound fails to load after start.
    onLoadingChange?: (loading: ElementKey[]) => void
    onError?: (message: string) => void
    // Called when the set of elements that couldn't load changes.
    onFailedChange?: (failed: ElementKey[]) => void

    constructor(settings: SoundscapeSettings) {
        this.settings = settings
    }

    get running() {
        return this.ctx?.state === 'running'
    }

    async start(onProgress?: (loaded: number, total: number) => void) {
        // All of this runs inside the tap on Play: phones only unlock audio
        // during a user gesture, so nothing here may wait before it.
        playAsMedia()
        this.paused = false
        if (this.ctx) {
            await this.ctx.resume()
            return
        }
        // Browsers only allow audio after a user gesture, so the context is
        // created here (from the Start button), not in the constructor.
        const ctx = new AudioContext()
        this.ctx = ctx
        // Some phones create it suspended even inside the gesture.
        void ctx.resume()
        // iOS suspends ("interrupts") audio for calls, Siri or a locked screen.
        // Pick up again on coming back, unless it was paused on purpose.
        document.addEventListener('visibilitychange', this.onVisible)
        this.buildGraph(ctx)

        // Only what the current settings need; the rest loads on demand.
        const keys = ELEMENT_KEYS.filter((k) => this.settings[k] > 0)
        const files = [...new Set([...keys.flatMap(elementFiles), ...this.ambienceFiles(this.settings.context)])]
        let loaded = 0
        onProgress?.(0, files.length)
        const results = await Promise.allSettled(
            files.map((f) => this.load(f).then(() => onProgress?.(++loaded, files.length)))
        )
        // Nothing loaded at all: the sound can't start. One missing element
        // only silences that element (see onFailedChange).
        const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
        if (failure && results.every((r) => r.status === 'rejected')) throw failure.reason
        await Promise.allSettled([
            ...keys.map((k) => this.ensureElement(k)),
            this.ensureAmbience(this.settings.context),
        ])

        this.applyAll(0.05)
        // Dev-only handle for poking at the mix from the console / tests.
        if (import.meta.env.DEV) (window as unknown as { __soundscape?: unknown }).__soundscape = this
        this.timer = window.setInterval(() => this.tick(), TICK_MS)
    }

    async stop() {
        this.paused = true
        stopPlayingAsMedia()
        await this.ctx?.suspend()
    }

    private paused = false
    private onVisible = () => {
        const ctx = this.ctx
        if (document.visibilityState === 'visible' && ctx && !this.paused && ctx.state !== 'running') {
            playAsMedia()
            void ctx.resume()
        }
    }

    dispose() {
        document.removeEventListener('visibilitychange', this.onVisible)
        stopPlayingAsMedia()
        window.clearInterval(this.timer)
        this.manual.clear()
        this.sources.forEach((s) => s.stop())
        this.ctx?.close()
        this.ctx = null
    }

    /** Follows new settings; `fade` (seconds) crossfades to them instead. */
    set(settings: SoundscapeSettings, fade = 0) {
        const prev = this.settings
        this.settings = settings
        if (!this.ctx) return
        // Three time constants get within 5% of the new mix. A change without
        // a fade (a slider) takes over from one in progress.
        this.fade = fade > 0 ? { until: this.ctx.currentTime + fade, smooth: fade / 3 } : { until: 0, smooth: 0 }
        // Turning thunder up shouldn't mean waiting out the old (long) gap.
        if (settings.thunder > prev.thunder + 0.05) {
            this.nextStrike = Math.min(this.nextStrike, this.ctx.currentTime + 1.5 + Math.random() * 3)
        }
        for (const key of ELEMENT_KEYS) if (settings[key] > 0) this.background(this.ensureElement(key))
        if (settings.context !== prev.context) this.background(this.ensureAmbience(settings.context))
        this.applyAll(settings.context !== prev.context ? CONTEXT_SMOOTH : SMOOTH)
    }

    setVolume(volume: number) {
        this.volume = volume
        if (this.ctx) this.nodes.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.1)
    }

    // -- loading -------------------------------------------------------------

    private get audio(): AudioContext {
        if (!this.ctx) throw new Error('Soundscape not started')
        return this.ctx
    }

    private buffer(file: string): AudioBuffer {
        const buffer = this.buffers.get(file)
        if (!buffer) throw new Error(`Sound not loaded: ${file}`)
        return buffer
    }

    private load(file: string): Promise<AudioBuffer> {
        let pending = this.loads.get(file)
        if (!pending) {
            const ctx = this.audio
            pending = (async () => {
                const res = await fetch(`/sounds/${file}.mp3`)
                if (!res.ok) throw new Error(`Missing sound: /sounds/${file}.mp3`)
                const buffer = await ctx.decodeAudioData(await res.arrayBuffer())
                this.buffers.set(file, buffer)
                return buffer
            })()
            // A failed load can be retried later (e.g. after fetching sounds).
            pending.catch(() => this.loads.delete(file))
            this.loads.set(file, pending)
        }
        return pending
    }

    private background(work: Promise<unknown>) {
        work.catch((err) => this.onError?.(err instanceof Error ? err.message : String(err)))
    }

    private notifyLoading() {
        this.onLoadingChange?.(ELEMENT_KEYS.filter((k) => this.elements[k]?.status === 'loading'))
        this.onFailedChange?.([...this.failed])
    }

    /** Tries the elements that failed to load again, if they're still turned up. */
    retry() {
        if (!this.ctx) return
        for (const key of [...this.failed]) {
            this.failed.delete(key)
            if (this.settings[key] > 0) this.background(this.ensureElement(key))
        }
        this.background(this.ensureAmbience(this.settings.context))
        this.notifyLoading()
    }

    private ensureElement(key: ElementKey): Promise<void> {
        const existing = this.elements[key]
        if (existing) return existing.ready
        const state: ElementState = {
            status: 'loading',
            ready: Promise.resolve(),
            layers: [],
            gustChains: [],
            gust: 0,
        }
        this.elements[key] = state
        state.ready = (async () => {
            try {
                await Promise.all(elementFiles(key).map((f) => this.load(f)))
                this.buildElement(key, state)
                state.status = 'ready'
                this.failed.delete(key)
                this.applyAll(SMOOTH)
            } catch (err) {
                delete this.elements[key]
                this.failed.add(key)
                throw err
            } finally {
                this.notifyLoading()
            }
        })()
        this.notifyLoading()
        return state.ready
    }

    private ambienceFiles(context: ContextKey) {
        return (CONTEXTS[context].ambience ?? []).map((a) => a.file)
    }

    private async ensureAmbience(context: ContextKey) {
        await Promise.all(
            this.ambienceFiles(context).map(async (file) => {
                await this.load(file)
                if (this.ambience.has(file)) return
                const gain = this.audio.createGain()
                gain.gain.value = 0
                gain.connect(this.nodes.local)
                this.loop(file, gain)
                this.ambience.set(file, gain)
            })
        )
        this.applyAll(CONTEXT_SMOOTH)
    }

    // -- setup ---------------------------------------------------------------

    private buildGraph(ctx: AudioContext) {
        const master = ctx.createGain()
        master.gain.value = this.volume
        // Close thunder over a downpour can stack past full scale; a gentle
        // compressor keeps those peaks from clipping without flattening the mix.
        const limiter = ctx.createDynamicsCompressor()
        limiter.threshold.value = -10
        limiter.knee.value = 6
        limiter.ratio.value = 8
        limiter.attack.value = 0.005
        limiter.release.value = 0.25
        master.connect(limiter).connect(ctx.destination)

        const room = ctx.createConvolver()
        room.buffer = makeImpulse(ctx, 0.8, 3)
        room.connect(master)
        const cave = ctx.createConvolver()
        cave.buffer = makeImpulse(ctx, 3.5, 2.2)
        cave.connect(master)

        const outdoor = ctx.createGain()
        const outdoorFilter = ctx.createBiquadFilter()
        outdoorFilter.type = 'lowpass'
        outdoor.connect(outdoorFilter)
        outdoorFilter.connect(master)
        const roomSend = ctx.createGain()
        const caveSend = ctx.createGain()
        outdoorFilter.connect(roomSend).connect(room)
        outdoorFilter.connect(caveSend).connect(cave)

        const local = ctx.createGain()
        local.connect(master)
        const localRoomSend = ctx.createGain()
        const localCaveSend = ctx.createGain()
        local.connect(localRoomSend).connect(room)
        local.connect(localCaveSend).connect(cave)

        this.nodes = { master, outdoor, outdoorFilter, local, roomSend, caveSend, localRoomSend, localCaveSend }
    }

    private buildElement(key: ElementKey, state: ElementState) {
        const el = elementDef(key)
        if (el.kind === 'events') {
            this.onsetsFor(el.file)
            return
        }
        const ctx = this.audio
        const entries = new Map<GainNode, AudioNode>()
        // Gusty elements get a filter + gain chain in front of each bus they feed.
        const entryFor = (bus: GainNode): AudioNode => {
            if (!el.gustiness) return bus
            let entry = entries.get(bus)
            if (!entry) {
                const filter = ctx.createBiquadFilter()
                filter.type = 'lowpass'
                filter.frequency.value = 20000
                const gain = ctx.createGain()
                filter.connect(gain).connect(bus)
                state.gustChains.push({ filter, gain })
                entries.set(bus, filter)
                entry = filter
            }
            return entry
        }
        state.layers = el.layers.map((layer) => {
            const gain = ctx.createGain()
            gain.gain.value = 0
            gain.connect(entryFor(layer.local ?? el.local ? this.nodes.local : this.nodes.outdoor))
            this.loop(layer.file, gain, layer.rate, layer.span)
            const level = clamp(LOOP_LEVEL / this.loudnessFor(layer.file), 0.2, 10)
            return { gain, curve: layer.curve, level, where: layer.where }
        })
    }

    private loop(file: string, dest: AudioNode, rate = 1, span?: [number, number]) {
        const src = this.audio.createBufferSource()
        src.buffer = this.buffer(file)
        src.loop = true
        const [from, to] = span ?? [0, src.buffer.duration]
        if (span) {
            src.loopStart = from
            src.loopEnd = Math.min(to, src.buffer.duration)
        }
        src.playbackRate.value = rate
        // Random start point, so layers sharing a file don't phase together.
        src.start(0, from + Math.random() * (Math.min(to, src.buffer.duration) - from))
        src.connect(dest)
        this.sources.push(src)
    }

    // -- mixing --------------------------------------------------------------

    private intensity(key: ElementKey) {
        const v = this.settings[key]
        return v <= 0 ? 0 : clamp(v + this.drift[key], 0.01, 1)
    }

    private applyAll(requested: number) {
        const ctx = this.ctx
        if (!ctx) return
        const now = ctx.currentTime
        const fading = now < this.fade.until
        const smooth = fading ? Math.max(requested, this.fade.smooth) : requested
        const where = this.settings.context
        const c = CONTEXTS[where]
        const n = this.nodes

        for (const key of ELEMENT_KEYS) {
            const x = this.intensity(key)
            for (const layer of this.elements[key]?.layers ?? []) {
                const target = x <= 0 ? 0 : evalCurve(layer.curve, x) * layer.level * (layer.where?.[where] ?? 1)
                layer.gain.gain.setTargetAtTime(target, now, smooth)
            }
        }
        for (const [file, gain] of this.ambience) {
            const target = c.ambience?.find((a) => a.file === file)?.gain ?? 0
            gain.gain.setTargetAtTime(target, now, fading ? Math.max(CONTEXT_SMOOTH, this.fade.smooth) : CONTEXT_SMOOTH)
        }

        n.outdoor.gain.setTargetAtTime(c.outdoorGain, now, smooth)
        n.outdoorFilter.frequency.setTargetAtTime(c.cutoff, now, smooth)
        n.roomSend.gain.setTargetAtTime(c.room, now, smooth)
        n.caveSend.gain.setTargetAtTime(c.cave, now, smooth)
        n.localRoomSend.gain.setTargetAtTime(c.room * 0.6, now, smooth)
        n.localCaveSend.gain.setTargetAtTime(c.cave * 0.8, now, smooth)
    }

    private tick() {
        const ctx = this.ctx
        if (!ctx || ctx.state !== 'running') return
        const now = ctx.currentTime

        // Slow random drift so a steady setting still breathes a little.
        for (const key of ELEMENT_KEYS) {
            this.drift[key] = clamp(this.drift[key] * 0.97 + (Math.random() - 0.5) * 0.012, -0.05, 0.05)
        }

        // Gusts and flicker: a smoothed random walk driving the element's
        // volume (and for wind, brightness). Depth grows with intensity.
        for (const key of ELEMENT_KEYS) {
            const state = this.elements[key]
            const el = elementDef(key)
            if (!state?.gustChains.length || el.kind !== 'loops') continue
            const x = this.intensity(key)
            state.gust = clamp(state.gust * 0.94 + (Math.random() - 0.5) * 0.35, -1, 1)
            const depth = (el.gustiness ?? 0) * x
            for (const chain of state.gustChains) {
                chain.gain.gain.setTargetAtTime(clamp(1 + depth * 0.7 * state.gust, 0.25, 1.8), now, 0.5)
                if (el.gustFilter) {
                    chain.filter.frequency.setTargetAtTime(
                        clamp((900 + 6000 * x) * (1 + depth * state.gust), 300, 14000),
                        now,
                        0.5
                    )
                }
            }
        }

        this.applyAll(SMOOTH)
        this.scheduleThunder(now)
    }

    private scheduleThunder(now: number) {
        const t = this.settings.thunder
        if (t <= 0 || this.elements.thunder?.status !== 'ready') {
            this.nextStrike = Infinity
            return
        }
        // Mean gap: about a minute for distant thunder, a few seconds when violent.
        const mean = 4 + 60 * Math.pow(1 - t, 2)
        if (this.nextStrike === Infinity) this.nextStrike = now + 1 + Math.random() * mean * 0.5
        if (now < this.nextStrike) return
        this.strike(t)
        this.nextStrike = now + Math.max(2, -Math.log(1 - Math.random()) * mean)
    }

    // -- effects -------------------------------------------------------------

    // A manual effect. Resolves with how long it plays, in seconds. The first
    // use of an effect loads its recording, so it may start a moment late.
    async trigger(effect: Effect): Promise<number> {
        if (effect.kind === 'thunder') {
            await this.ensureElement('thunder')
            const closeness = clamp(effect.closeness + (Math.random() - 0.5) * 0.1, 0, 1)
            const { duration, src, env } = this.strike(Math.max(effect.closeness, 0.3), closeness)
            this.track(effect.key, src, env)
            return duration
        }

        const buffer = await this.load(effect.file)
        const ctx = this.audio
        const now = ctx.currentTime
        const duration = Math.min(effect.duration, buffer.duration)
        const latest = Math.max(0, buffer.duration - duration)
        let offset = 0
        if (typeof effect.pick === 'number') offset = Math.min(effect.pick, latest)
        if (effect.pick === 'random') offset = Math.random() * latest
        if (effect.pick === 'onset') {
            const onsets = this.onsetsFor(effect.file).filter((o) => o <= latest)
            offset = onsets.length ? onsets[Math.floor(Math.random() * onsets.length)] : Math.random() * latest
        }

        const src = ctx.createBufferSource()
        src.buffer = buffer
        // Slight pitch and position changes so repeats don't sound identical.
        src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.06
        const env = ctx.createGain()
        env.gain.setValueAtTime(0, now)
        const level = clamp(EFFECT_LEVEL / this.loudnessFor(effect.file), 0.25, 4)
        env.gain.linearRampToValueAtTime(effect.gain * level, now + effect.fadeIn)
        env.gain.setTargetAtTime(0, now + Math.max(effect.fadeIn, duration - 1.5), 0.4)
        const pan = ctx.createStereoPanner()
        pan.pan.value = (Math.random() - 0.5) * 1.2

        src.connect(env)
            .connect(pan)
            .connect(effect.outdoor ? this.nodes.outdoor : this.nodes.local)
        src.start(now, offset, duration)
        src.onended = () => pan.disconnect()
        this.track(effect.key, src, env)
        return duration
    }

    private track(key: string, src: AudioBufferSourceNode, env: GainNode) {
        const list = this.manual.get(key) ?? []
        list.push({ src, env })
        this.manual.set(key, list)
        src.addEventListener('ended', () => {
            const left = (this.manual.get(key) ?? []).filter((n) => n.src !== src)
            if (left.length) this.manual.set(key, left)
            else this.manual.delete(key)
        })
    }

    /** Fades out an effect fired by hand (a lit pad pressed again). */
    stopEffect(key: string) {
        const ctx = this.ctx
        if (!ctx) return
        const now = ctx.currentTime
        for (const { src, env } of this.manual.get(key) ?? []) {
            env.gain.cancelScheduledValues(now)
            env.gain.setValueAtTime(env.gain.value, now)
            env.gain.linearRampToValueAtTime(0, now + 0.2)
            src.stop(now + 0.25)
        }
        this.manual.delete(key)
    }

    stopAllEffects() {
        for (const key of [...this.manual.keys()]) this.stopEffect(key)
    }

    private loudnessFor(file: string) {
        let value = this.loudnessCache.get(file)
        if (value === undefined) {
            value = loudness(this.buffer(file)) || EFFECT_LEVEL
            this.loudnessCache.set(file, value)
        }
        return value
    }

    private onsetsFor(file: string) {
        let onsets = this.onsetCache.get(file)
        if (!onsets) {
            onsets = findOnsets(this.buffer(file))
            this.onsetCache.set(file, onsets)
        }
        return onsets
    }

    private strike(t: number, closenessOverride?: number) {
        const ctx = this.audio
        const file = elementFiles('thunder')[0]
        const buffer = this.buffer(file)
        const now = ctx.currentTime

        // Closer (louder, brighter, sharper attack) the higher the slider.
        const closeness = closenessOverride ?? clamp(t * 0.85 + (Math.random() - 0.5) * 0.5, 0, 1)
        const peak = (0.2 + 0.8 * closeness) * Math.pow(t, 0.3)
        const duration = 5 + Math.random() * 5
        const onsets = this.onsetsFor(file)
        const offsets = onsets.length ? onsets : [0]
        const offset = Math.min(
            offsets[Math.floor(Math.random() * offsets.length)],
            Math.max(0, buffer.duration - duration)
        )

        const src = ctx.createBufferSource()
        src.buffer = buffer
        src.playbackRate.value = 0.85 + 0.15 * closeness + (Math.random() - 0.5) * 0.06
        const filter = ctx.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = 250 + 9000 * closeness * closeness
        const env = ctx.createGain()
        const attack = closeness > 0.6 ? 0.01 : 0.4
        env.gain.setValueAtTime(0, now)
        env.gain.linearRampToValueAtTime(peak, now + attack)
        env.gain.setTargetAtTime(0, now + duration - 2.5, 0.8)

        src.connect(filter).connect(env).connect(this.nodes.outdoor)
        src.start(now, offset, duration)
        src.onended = () => env.disconnect()
        return { duration, src, env }
    }
}
