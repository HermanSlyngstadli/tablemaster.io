import { useCallback, useEffect, useRef, useState } from 'react'
import { EFFECTS, type Effect, type ElementKey, type SoundscapeSettings } from './definitions'
import { SoundscapeEngine } from './engine'

export type SoundStatus =
    | { kind: 'idle' }
    | { kind: 'loading'; loaded: number; total: number }
    | { kind: 'playing' }
    | { kind: 'paused' }
    | { kind: 'error'; message: string }

/** An effect that is sounding now; id restarts its progress animation on re-trigger. */
export type PlayingEffect = { id: number; seconds: number }

/** True when a key press belongs to a text field, not to a shortcut. */
export const isTyping = (target: EventTarget | null) => {
    const el = target as HTMLElement | null
    if (!el) return false
    return (
        el.isContentEditable ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range')
    )
}

/**
 * Plays a soundscape: the engine, play, pause and stop, volume, a clock, and
 * effects with their number-key shortcuts. Shared by the Soundscape tool and
 * run mode. `settings` may change while playing; the mix follows it.
 */
export const useSoundscape = (
    settings: SoundscapeSettings,
    // `effects` limits the number keys to the effects on offer (a scene's pick).
    // `fade` crossfades to new settings over that many seconds; 0 follows them
    // like a slider. It applies to the change it arrives with.
    {
        shortcuts = true,
        effects = EFFECTS,
        fade = 0,
    }: { shortcuts?: boolean; effects?: Effect[]; fade?: number } = {}
) => {
    const [volume, setVolume] = useState(0.8)
    const [status, setStatus] = useState<SoundStatus>({ kind: 'idle' })
    const [loadingKeys, setLoadingKeys] = useState<ElementKey[]>([])
    const [failedKeys, setFailedKeys] = useState<ElementKey[]>([])
    const [missingEffects, setMissingEffects] = useState<string[]>([])
    const [loadError, setLoadError] = useState<string | null>(null)
    const [playing, setPlaying] = useState<Record<string, PlayingEffect>>({})
    const [elapsed, setElapsed] = useState(0)
    const engine = useRef<SoundscapeEngine | null>(null)
    // Bumped by Stop, so a start that was cancelled while loading doesn't
    // report itself as playing when its downloads finish.
    const generation = useRef(0)
    const latest = useRef({ settings, volume, fade })
    latest.current = { settings, volume, fade }

    useEffect(() => () => engine.current?.dispose(), [])
    useEffect(() => engine.current?.set(settings, latest.current.fade), [settings])
    useEffect(() => engine.current?.setVolume(volume), [volume])

    const running = status.kind === 'playing'

    // The clock runs while sound plays and holds while paused.
    useEffect(() => {
        if (!running) return
        const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000)
        return () => window.clearInterval(timer)
    }, [running])

    const play = useCallback(async () => {
        const run = generation.current
        try {
            if (!engine.current) {
                engine.current = new SoundscapeEngine(latest.current.settings)
                engine.current.setVolume(latest.current.volume)
                engine.current.onLoadingChange = setLoadingKeys
                engine.current.onFailedChange = setFailedKeys
                engine.current.onError = setLoadError
            }
            setStatus({ kind: 'loading', loaded: 0, total: 0 })
            await engine.current.start((loaded, total) => {
                if (generation.current === run) setStatus({ kind: 'loading', loaded, total })
            })
            if (generation.current === run) setStatus({ kind: 'playing' })
        } catch (err) {
            if (generation.current !== run) return
            engine.current?.dispose()
            engine.current = null
            setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
        }
    }, [])

    const pause = useCallback(async () => {
        await engine.current?.stop()
        setStatus({ kind: 'paused' })
    }, [])

    /** Stops everything and resets the clock. Also cancels a start that is still loading. */
    const stop = useCallback(() => {
        generation.current++
        engine.current?.dispose()
        engine.current = null
        setStatus({ kind: 'idle' })
        setPlaying({})
        setLoadingKeys([])
        setFailedKeys([])
        setLoadError(null)
        setElapsed(0)
    }, [])

    const toggle = useCallback(() => (running ? pause() : play()), [running, pause, play])

    const fire = useCallback(
        async (effect: Effect) => {
            if (!engine.current || !running) return
            let seconds: number
            try {
                seconds = await engine.current.trigger(effect)
            } catch {
                // The pad stays in place but says it's unavailable.
                setMissingEffects((list) => (list.includes(effect.key) ? list : [...list, effect.key]))
                return
            }
            setMissingEffects((list) => list.filter((k) => k !== effect.key))
            const id = Date.now()
            setPlaying((p) => ({ ...p, [effect.key]: { id, seconds } }))
            setTimeout(
                () =>
                    setPlaying((p) => {
                        if (p[effect.key]?.id !== id) return p
                        const next = { ...p }
                        delete next[effect.key]
                        return next
                    }),
                seconds * 1000
            )
        },
        [running]
    )

    const stopEffect = useCallback((key: string) => {
        engine.current?.stopEffect(key)
        setPlaying((p) => {
            const next = { ...p }
            delete next[key]
            return next
        })
    }, [])

    const stopAllEffects = useCallback(() => {
        engine.current?.stopAllEffects()
        setPlaying({})
    }, [])

    /** A lit pad stops its sound; an unlit one plays it. */
    const press = useCallback(
        (effect: Effect) => (playing[effect.key] ? stopEffect(effect.key) : fire(effect)),
        [playing, stopEffect, fire]
    )

    /** Tries failed sounds and effects again. */
    const retry = useCallback(() => {
        setMissingEffects([])
        setLoadError(null)
        engine.current?.retry()
    }, [])

    // Number keys play effects, so a GM can play them without looking.
    useEffect(() => {
        if (!shortcuts) return
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || isTyping(e.target)) return
            const effect = effects.find((fx) => fx.shortcut === e.key)
            if (effect) {
                e.preventDefault()
                press(effect)
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [press, shortcuts, effects])

    return {
        status,
        running,
        play,
        pause,
        stop,
        toggle,
        volume,
        setVolume,
        fire,
        press,
        stopEffect,
        stopAllEffects,
        playing,
        elapsed,
        loadingKeys,
        failedKeys,
        missingEffects,
        retry,
        loadError,
    }
}
