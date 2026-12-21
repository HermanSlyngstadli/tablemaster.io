// Dynamic soundscape mixer (Web Audio). The UI sets a few high-level values —
// rain/wind/thunder intensity and where you are — and the engine turns them
// into layer volumes, gusts, thunder strikes and room acoustics.
//
// Signal graph:
//
//   rain/wind layers ─┐            ┌─> dry ─────────────┐
//   (wind via gust    ├─> outdoor ─┤   (low-pass by     ├─> master ─> out
//    filter+gain)     │   bus      └─> room / cave      │
//   thunder strikes ──┘                reverb sends ────┤
//   local layers (rain on tent/window, cave drips) ─────┘  (not muffled)

import {
    CONTEXTS,
    ELEMENTS,
    allFiles,
    type ContextKey,
    type Curve,
    type Effect,
    type ElementKey,
    type EventElement,
    type LoopElement,
    type SoundscapeSettings,
} from './definitions'

const TICK_MS = 200
const SMOOTH = 0.35 // seconds; time constant for slider changes
const CONTEXT_SMOOTH = 0.7 // walking into a cave takes a moment

export const evalCurve = (curve: Curve, x: number): number => {
    if (x <= curve[0][0]) return curve[0][1]
    for (let i = 1; i < curve.length; i++) {
        const [x1, y1] = curve[i]
        const [x0, y0] = curve[i - 1]
        if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    }
    return curve[curve.length - 1][1]
}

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

// Find where the individual claps start in a thunder recording, so strikes can
// be cut from it instead of looping the whole file.
const findOnsets = (buffer: AudioBuffer): number[] => {
    const data = buffer.getChannelData(0)
    const win = Math.floor(buffer.sampleRate * 0.05)
    const rms: number[] = []
    for (let i = 0; i + win < data.length; i += win) {
        let sum = 0
        for (let j = i; j < i + win; j++) sum += data[j] * data[j]
        rms.push(Math.sqrt(sum / win))
    }
    const mean = rms.reduce((a, b) => a + b, 0) / rms.length
    const sd = Math.sqrt(rms.reduce((a, b) => a + (b - mean) ** 2, 0) / rms.length)
    const threshold = mean + 1.2 * sd
    const onsets: number[] = []
    let last = -Infinity
    for (let i = 1; i < rms.length; i++) {
        const t = (i * win) / buffer.sampleRate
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
    const data = buffer.getChannelData(0)
    const win = Math.floor(buffer.sampleRate * 0.05)
    const levels: number[] = []
    for (let i = 0; i + win < data.length; i += win) {
        let sum = 0
        for (let j = i; j < i + win; j++) sum += data[j] * data[j]
        levels.push(Math.sqrt(sum / win))
    }
    levels.sort((a, b) => a - b)
    const loud = levels.slice(Math.floor(levels.length / 2))
    return loud.reduce((a, b) => a + b, 0) / Math.max(1, loud.length)
}

// Effects are levelled to this, then scaled by their own `gain`. Source
// recordings differ ~13x in level (a faint owl vs. a loud singing bowl).
const EFFECT_LEVEL = 0.05

type LayerNode = { gain: GainNode; curve: Curve; where?: Partial<Record<ContextKey, number>> }

export class SoundscapeEngine {
    private ctx: AudioContext | null = null
    private buffers = new Map<string, AudioBuffer>()
    private sources: AudioBufferSourceNode[] = []
    private layers: Record<string, LayerNode[]> = {}
    private ambience: { gain: GainNode; file: string }[] = []
    private nodes!: {
        master: GainNode
        outdoor: GainNode
        outdoorFilter: BiquadFilterNode
        local: GainNode
        roomSend: GainNode
        caveSend: GainNode
        localRoomSend: GainNode
        localCaveSend: GainNode
        windFilter: BiquadFilterNode
        windGust: GainNode
    }
    private settings: SoundscapeSettings
    private volume = 0.8
    private drift: Record<ElementKey, number> = { rain: 0, wind: 0, thunder: 0 }
    private gust = 0
    private thunderOnsets: number[] = []
    private nextStrike = Infinity
    private timer: number | undefined

    constructor(settings: SoundscapeSettings) {
        this.settings = settings
    }

    get running() {
        return this.ctx?.state === 'running'
    }

    async start(onProgress?: (loaded: number, total: number) => void) {
        if (this.ctx) {
            await this.ctx.resume()
            return
        }
        // Browsers only allow audio after a user gesture, so the context is
        // created here (from the Start button), not in the constructor.
        const ctx = new AudioContext()
        this.ctx = ctx

        const files = allFiles()
        let loaded = 0
        await Promise.all(
            files.map(async (file) => {
                const res = await fetch(`/sounds/${file}.mp3`)
                if (!res.ok) throw new Error(`Missing sound: /sounds/${file}.mp3`)
                this.buffers.set(file, await ctx.decodeAudioData(await res.arrayBuffer()))
                onProgress?.(++loaded, files.length)
            })
        )

        this.buildGraph(ctx)
        this.applyAll(0.05)
        // Dev-only handle for poking at the mix from the console / tests.
        if (import.meta.env.DEV) (window as unknown as { __soundscape?: unknown }).__soundscape = this
        this.timer = window.setInterval(() => this.tick(), TICK_MS)
    }

    async stop() {
        await this.ctx?.suspend()
    }

    dispose() {
        window.clearInterval(this.timer)
        this.sources.forEach((s) => s.stop())
        this.ctx?.close()
        this.ctx = null
    }

    set(settings: SoundscapeSettings) {
        const prev = this.settings
        this.settings = settings
        if (!this.ctx) return
        // Turning thunder up shouldn't mean waiting out the old (long) gap.
        if (settings.thunder > prev.thunder + 0.05) {
            this.nextStrike = Math.min(this.nextStrike, this.ctx.currentTime + 1.5 + Math.random() * 3)
        }
        this.applyAll(settings.context !== prev.context ? CONTEXT_SMOOTH : SMOOTH)
    }

    setVolume(volume: number) {
        this.volume = volume
        if (this.ctx) this.nodes.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.1)
    }

    // -- setup ---------------------------------------------------------------

    private get audio(): AudioContext {
        if (!this.ctx) throw new Error('Soundscape not started')
        return this.ctx
    }

    private buffer(file: string): AudioBuffer {
        const buffer = this.buffers.get(file)
        if (!buffer) throw new Error(`Sound not loaded: ${file}`)
        return buffer
    }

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

        const windFilter = ctx.createBiquadFilter()
        windFilter.type = 'lowpass'
        windFilter.frequency.value = 3000
        const windGust = ctx.createGain()
        windFilter.connect(windGust).connect(outdoor)

        this.nodes = {
            master,
            outdoor,
            outdoorFilter,
            local,
            roomSend,
            caveSend,
            localRoomSend,
            localCaveSend,
            windFilter,
            windGust,
        }

        for (const [key, el] of Object.entries(ELEMENTS) as [ElementKey, LoopElement | EventElement][]) {
            if (el.kind === 'events') {
                this.thunderOnsets = this.onsetsFor(el.file)
                continue
            }
            this.layers[key] = el.layers.map((layer) => {
                const gain = ctx.createGain()
                gain.gain.value = 0
                const dest = layer.local ? local : key === 'wind' ? windFilter : outdoor
                gain.connect(dest)
                this.loop(layer.file, gain)
                return { gain, curve: layer.curve, where: layer.where }
            })
        }

        for (const ctxDef of Object.values(CONTEXTS)) {
            for (const amb of ctxDef.ambience ?? []) {
                if (this.ambience.some((a) => a.file === amb.file)) continue
                const gain = ctx.createGain()
                gain.gain.value = 0
                gain.connect(local)
                this.loop(amb.file, gain)
                this.ambience.push({ gain, file: amb.file })
            }
        }
    }

    private loop(file: string, dest: AudioNode) {
        const ctx = this.audio
        const src = ctx.createBufferSource()
        src.buffer = this.buffer(file)
        src.loop = true
        // Random start point, so layers sharing a length don't phase together.
        src.start(0, Math.random() * src.buffer.duration)
        src.connect(dest)
        this.sources.push(src)
    }

    // -- mixing --------------------------------------------------------------

    private intensity(key: ElementKey) {
        const v = this.settings[key]
        return v <= 0 ? 0 : clamp(v + this.drift[key], 0.01, 1)
    }

    private applyAll(smooth: number) {
        const ctx = this.audio
        const now = ctx.currentTime
        const where = this.settings.context
        const c = CONTEXTS[where]
        const n = this.nodes

        for (const key of Object.keys(this.layers) as ElementKey[]) {
            const x = this.intensity(key)
            for (const layer of this.layers[key]) {
                const target = x <= 0 ? 0 : evalCurve(layer.curve, x) * (layer.where?.[where] ?? 1)
                layer.gain.gain.setTargetAtTime(target, now, smooth)
            }
        }
        for (const amb of this.ambience) {
            const target = c.ambience?.find((a) => a.file === amb.file)?.gain ?? 0
            amb.gain.gain.setTargetAtTime(target, now, CONTEXT_SMOOTH)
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
        for (const key of Object.keys(this.drift) as ElementKey[]) {
            this.drift[key] = clamp(this.drift[key] * 0.97 + (Math.random() - 0.5) * 0.012, -0.05, 0.05)
        }

        // Gusts: a smoothed random walk driving the wind bus's volume and
        // brightness. Depth grows with wind intensity; a breeze stays steady.
        const wind = this.intensity('wind')
        const gustiness = (ELEMENTS.wind as LoopElement).gustiness ?? 0
        this.gust = clamp(this.gust * 0.94 + (Math.random() - 0.5) * 0.35, -1, 1)
        const depth = gustiness * wind
        this.nodes.windGust.gain.setTargetAtTime(clamp(1 + depth * 0.7 * this.gust, 0.25, 1.8), now, 0.5)
        this.nodes.windFilter.frequency.setTargetAtTime(
            clamp((900 + 6000 * wind) * (1 + depth * this.gust), 300, 14000),
            now,
            0.5
        )

        this.applyAll(SMOOTH)
        this.scheduleThunder(now)
    }

    private scheduleThunder(now: number) {
        const t = this.settings.thunder
        if (t <= 0) {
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

    // A manual effect. Returns how long it plays, in seconds.
    trigger(effect: Effect): number {
        if (effect.kind === 'thunder') {
            const closeness = clamp(effect.closeness + (Math.random() - 0.5) * 0.1, 0, 1)
            return this.strike(Math.max(effect.closeness, 0.3), closeness)
        }

        const ctx = this.audio
        const now = ctx.currentTime
        const buffer = this.buffer(effect.file)
        const duration = Math.min(effect.duration, buffer.duration)
        const latest = Math.max(0, buffer.duration - duration)
        let offset = 0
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
        return duration
    }

    private loudnessCache = new Map<string, number>()
    private loudnessFor(file: string) {
        let value = this.loudnessCache.get(file)
        if (value === undefined) {
            value = loudness(this.buffer(file)) || EFFECT_LEVEL
            this.loudnessCache.set(file, value)
        }
        return value
    }

    private onsetCache = new Map<string, number[]>()
    private onsetsFor(file: string) {
        let onsets = this.onsetCache.get(file)
        if (!onsets) {
            onsets = findOnsets(this.buffer(file))
            this.onsetCache.set(file, onsets)
        }
        return onsets
    }

    private strike(t: number, closenessOverride?: number): number {
        const ctx = this.audio
        const buffer = this.buffer((ELEMENTS.thunder as EventElement).file)
        const now = ctx.currentTime

        // Closer (louder, brighter, sharper attack) the higher the slider.
        const closeness = closenessOverride ?? clamp(t * 0.85 + (Math.random() - 0.5) * 0.5, 0, 1)
        const peak = (0.2 + 0.8 * closeness) * Math.pow(t, 0.3)
        const duration = 5 + Math.random() * 5
        const offsets = this.thunderOnsets.length ? this.thunderOnsets : [0]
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
        return duration
    }
}
