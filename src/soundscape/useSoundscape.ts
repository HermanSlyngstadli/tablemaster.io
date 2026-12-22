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
 * Plays a soundscape: the engine, play and pause, volume, and effects with
 * their number-key shortcuts. Shared by the Soundscape tool and run mode.
 * `settings` may change while playing; the mix follows it.
 */
export const useSoundscape = (settings: SoundscapeSettings, { shortcuts = true } = {}) => {
    const [volume, setVolume] = useState(0.8)
    const [status, setStatus] = useState<SoundStatus>({ kind: 'idle' })
    const [loadingKeys, setLoadingKeys] = useState<ElementKey[]>([])
    const [loadError, setLoadError] = useState<string | null>(null)
    const [playing, setPlaying] = useState<Record<string, PlayingEffect>>({})
    const engine = useRef<SoundscapeEngine | null>(null)
    const latest = useRef({ settings, volume })
    latest.current = { settings, volume }

    useEffect(() => () => engine.current?.dispose(), [])
    useEffect(() => engine.current?.set(settings), [settings])
    useEffect(() => engine.current?.setVolume(volume), [volume])

    const running = status.kind === 'playing'

    const play = useCallback(async () => {
        try {
            if (!engine.current) {
                engine.current = new SoundscapeEngine(latest.current.settings)
                engine.current.setVolume(latest.current.volume)
                engine.current.onLoadingChange = setLoadingKeys
                engine.current.onError = setLoadError
            }
            setStatus({ kind: 'loading', loaded: 0, total: 0 })
            await engine.current.start((loaded, total) => setStatus({ kind: 'loading', loaded, total }))
            setStatus({ kind: 'playing' })
        } catch (err) {
            engine.current?.dispose()
            engine.current = null
            setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
        }
    }, [])

    const pause = useCallback(async () => {
        await engine.current?.stop()
        setStatus({ kind: 'paused' })
    }, [])

    const toggle = useCallback(() => (running ? pause() : play()), [running, pause, play])

    const fire = useCallback(
        async (effect: Effect) => {
            if (!engine.current || !running) return
            let seconds: number
            try {
                seconds = await engine.current.trigger(effect)
            } catch (err) {
                setLoadError(err instanceof Error ? err.message : String(err))
                return
            }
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

    // Number keys fire effects, so a GM can play them without looking.
    useEffect(() => {
        if (!shortcuts) return
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || isTyping(e.target)) return
            const effect = EFFECTS.find((fx) => fx.shortcut === e.key)
            if (effect) {
                e.preventDefault()
                fire(effect)
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [fire, shortcuts])

    return { status, running, play, pause, toggle, volume, setVolume, fire, playing, loadingKeys, loadError }
}
