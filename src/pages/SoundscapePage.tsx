import { useCallback, useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import { Alert, Button, Heading, Paragraph, ToggleGroup } from '@digdir/designsystemet-react'
import { MainContent } from '../components/MainContent'
import { PageContainer } from '../components/PageContainer'
import { SideNavigation } from '../components/SideNavigation'
import {
    CONTEXTS,
    DEFAULT_SETTINGS,
    EFFECTS,
    ELEMENTS,
    SCENES,
    stageFor,
    type ContextKey,
    type Effect,
    type ElementKey,
    type SoundscapeSettings,
} from '../soundscape/definitions'
import { SoundscapeEngine } from '../soundscape/engine'

type Status =
    | { kind: 'idle' }
    | { kind: 'loading'; loaded: number; total: number }
    | { kind: 'playing' }
    | {
          kind: 'paused'
      }
    | { kind: 'error'; message: string }

const Header = styled.header`
    padding: 16px;
    border-bottom: 1px solid var(--ds-color-border-subtle);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
`

const Subtitle = styled(Paragraph)`
    margin-top: 4px;
    color: var(--ds-color-neutral-text-subtle);
`

const Transport = styled.div`
    display: flex;
    align-items: center;
    gap: 16px;
`

const VolumeLabel = styled.label`
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.9rem;
    color: var(--ds-color-neutral-text-subtle);
`

const Body = styled.div`
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 24px 16px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    gap: 32px;
    align-content: start;

    @media (max-width: 900px) {
        grid-template-columns: minmax(0, 1fr);
    }
`

const Column = styled.div`
    display: flex;
    flex-direction: column;
    gap: 32px;
    min-width: 0;
`

const Section = styled.section`
    display: flex;
    flex-direction: column;
    gap: 16px;
`

const ElementControl = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
`

const ElementHeader = styled.div`
    display: flex;
    justify-content: space-between;
    align-items: baseline;
`

const ElementName = styled.label`
    font-weight: 600;
    font-size: 1.05rem;
`

const StageNow = styled.span`
    color: var(--ds-color-accent-text-default);
    font-weight: 600;
`

const Range = styled.input`
    width: 100%;
    margin: 0;
    accent-color: var(--ds-color-accent-base-default);
`

const StageScale = styled.div`
    position: relative;
    height: 1.2em;
    font-size: 0.75rem;
    color: var(--ds-color-neutral-text-subtle);

    span {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
    }
    span:first-child {
        transform: none;
    }
`

const ContextDescription = styled(Paragraph)`
    color: var(--ds-color-neutral-text-subtle);
`

// Scenes span both columns at the top: picking a scene is usually the first
// thing you do, and the sliders below then show what it set.
const ScenesRow = styled(Section)`
    grid-column: 1 / -1;
`

// Even rows only: 8 across, 4 + 4, or 2 per row — never a lone straggler.
const SceneGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));

    @media (min-width: 1300px) {
        grid-template-columns: repeat(8, minmax(0, 1fr));
    }
    @media (max-width: 600px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    gap: 8px;
`

const SceneButton = styled.button<{ $active: boolean }>`
    padding: 12px;
    min-height: 64px;
    text-align: left;
    font: inherit;
    border-radius: var(--ds-border-radius-md, 8px);
    cursor: pointer;
    color: ${(p) => (p.$active ? 'var(--ds-color-primary-text-default)' : 'var(--ds-color-neutral-text-default)')};
    background: ${(p) =>
        p.$active ? 'var(--ds-color-primary-surface-tinted)' : 'var(--ds-color-neutral-surface-default)'};
    border: 1px solid
        ${(p) => (p.$active ? 'var(--ds-color-primary-border-default)' : 'var(--ds-color-neutral-border-subtle)')};

    &:hover {
        border-color: var(--ds-color-neutral-border-default);
    }
    &:focus-visible {
        outline: 2px solid var(--ds-color-focus-outer);
        outline-offset: 2px;
    }
`

const SceneMeta = styled.span`
    display: block;
    margin-top: 4px;
    font-size: 0.75rem;
    color: var(--ds-color-neutral-text-subtle);
`

const SideColumn = styled.div`
    display: flex;
    flex-direction: column;
    gap: 32px;
    min-width: 0;
`

const EffectGroup = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
`

const EffectGroupLabel = styled.span`
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--ds-color-neutral-text-subtle);
`

const EffectGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
`

const EffectButton = styled.button`
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    font: inherit;
    text-align: left;
    color: var(--ds-color-neutral-text-default);
    background: var(--ds-color-neutral-surface-default);
    border: 1px solid var(--ds-color-neutral-border-subtle);
    border-radius: var(--ds-border-radius-md, 8px);
    cursor: pointer;

    &:hover:not(:disabled) {
        border-color: var(--ds-color-neutral-border-default);
        background: var(--ds-color-neutral-surface-hover);
    }
    &:active:not(:disabled) {
        background: var(--ds-color-neutral-surface-active);
    }
    &:disabled {
        cursor: not-allowed;
        opacity: 0.5;
    }
    &:focus-visible {
        outline: 2px solid var(--ds-color-focus-outer);
        outline-offset: 2px;
    }
`

const Kbd = styled.kbd`
    flex-shrink: 0;
    min-width: 1.4em;
    padding: 0 4px;
    font: inherit;
    font-size: 0.75rem;
    text-align: center;
    border-radius: 4px;
    border: 1px solid var(--ds-color-neutral-border-default);
    color: var(--ds-color-neutral-text-subtle);
`

// Drains left-to-right over the effect's length, so you can see it playing.
const Progress = styled.span<{ $seconds: number }>`
    position: absolute;
    left: 0;
    bottom: 0;
    height: 3px;
    width: 100%;
    background: var(--ds-color-accent-base-default);
    transform-origin: left;
    animation: drain ${(p) => p.$seconds}s linear forwards;

    @keyframes drain {
        from {
            transform: scaleX(1);
        }
        to {
            transform: scaleX(0);
        }
    }
`

const Hint = styled(Paragraph)`
    color: var(--ds-color-neutral-text-subtle);
`

const EFFECT_GROUPS = [...new Set(EFFECTS.map((e) => e.group))]

const ELEMENT_KEYS = Object.keys(ELEMENTS) as ElementKey[]
const CONTEXT_KEYS = Object.keys(CONTEXTS) as ContextKey[]

const sameSettings = (a: SoundscapeSettings, b: SoundscapeSettings) =>
    a.context === b.context && ELEMENT_KEYS.every((k) => Math.abs(a[k] - b[k]) < 0.005)

const describeScene = (s: SoundscapeSettings) =>
    [
        ...ELEMENT_KEYS.filter((k) => s[k] > 0).map((k) => stageFor(ELEMENTS[k].stages, s[k]).toLowerCase()),
        CONTEXTS[s.context].label.toLowerCase(),
    ].join(' · ')

export const SoundscapePage = () => {
    const [settings, setSettings] = useState<SoundscapeSettings>(DEFAULT_SETTINGS)
    const [volume, setVolume] = useState(0.8)
    const [status, setStatus] = useState<Status>({ kind: 'idle' })
    const engine = useRef<SoundscapeEngine | null>(null)

    useEffect(() => () => engine.current?.dispose(), [])
    useEffect(() => engine.current?.set(settings), [settings])
    useEffect(() => engine.current?.setVolume(volume), [volume])

    // key -> { id, seconds }: id restarts the progress animation on re-trigger.
    const [playing, setPlaying] = useState<Record<string, { id: number; seconds: number }>>({})
    const running = status.kind === 'playing'

    const fire = useCallback(
        (effect: Effect) => {
            if (!engine.current || !running) return
            const seconds = engine.current.trigger(effect)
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
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
            const target = e.target as HTMLElement
            const typing =
                target.isContentEditable ||
                target.tagName === 'TEXTAREA' ||
                target.tagName === 'SELECT' ||
                (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range')
            if (typing) return
            const effect = EFFECTS.find((fx) => fx.shortcut === e.key)
            if (effect) {
                e.preventDefault()
                fire(effect)
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [fire])

    const toggle = async () => {
        if (status.kind === 'playing') {
            await engine.current?.stop()
            setStatus({ kind: 'paused' })
            return
        }
        try {
            if (!engine.current) {
                engine.current = new SoundscapeEngine(settings)
                engine.current.setVolume(volume)
            }
            setStatus({ kind: 'loading', loaded: 0, total: 0 })
            await engine.current.start((loaded, total) => setStatus({ kind: 'loading', loaded, total }))
            setStatus({ kind: 'playing' })
        } catch (err) {
            engine.current?.dispose()
            engine.current = null
            setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
        }
    }

    const update = (patch: Partial<SoundscapeSettings>) => setSettings((s) => ({ ...s, ...patch }))

    const buttonLabel =
        status.kind === 'playing'
            ? 'Pause'
            : status.kind === 'loading'
            ? `Loading sounds… ${status.total ? `${status.loaded}/${status.total}` : ''}`
            : status.kind === 'paused'
            ? 'Resume'
            : 'Start soundscape'

    return (
        <PageContainer>
            <SideNavigation />
            <MainContent>
                <Header>
                    <div>
                        <Heading level={1} data-size="md">
                            Soundscape
                        </Heading>
                        <Subtitle data-size="sm">
                            Set the weather and where you are. The mixing happens behind the scenes.
                        </Subtitle>
                    </div>
                    <Transport>
                        <VolumeLabel>
                            Volume
                            <Range
                                type="range"
                                min={0}
                                max={1}
                                step={0.01}
                                value={volume}
                                onChange={(e) => setVolume(Number(e.target.value))}
                                style={{ width: 120 }}
                            />
                        </VolumeLabel>
                        <Button onClick={toggle} disabled={status.kind === 'loading'} aria-live="polite">
                            {buttonLabel}
                        </Button>
                    </Transport>
                </Header>

                <Body>
                    <ScenesRow aria-labelledby="scenes-heading">
                        <Heading level={2} data-size="xs" id="scenes-heading">
                            Scenes
                        </Heading>
                        <SceneGrid>
                            {SCENES.map((scene) => (
                                <SceneButton
                                    key={scene.name}
                                    type="button"
                                    $active={sameSettings(settings, scene.settings)}
                                    aria-pressed={sameSettings(settings, scene.settings)}
                                    onClick={() => setSettings(scene.settings)}
                                >
                                    {scene.name}
                                    <SceneMeta>{describeScene(scene.settings)}</SceneMeta>
                                </SceneButton>
                            ))}
                        </SceneGrid>
                    </ScenesRow>

                    <Column>
                        {status.kind === 'error' && (
                            <Alert data-color="danger">
                                {status.message}. The POC sounds aren&apos;t in git; run{' '}
                                <code>scripts/fetch-poc-sounds.sh</code> to download them.
                            </Alert>
                        )}

                        <Section aria-labelledby="weather-heading">
                            <Heading level={2} data-size="xs" id="weather-heading">
                                Weather
                            </Heading>
                            {ELEMENT_KEYS.map((key) => {
                                const el = ELEMENTS[key]
                                const value = settings[key]
                                const stage = stageFor(el.stages, value)
                                return (
                                    <ElementControl key={key}>
                                        <ElementHeader>
                                            <ElementName htmlFor={`el-${key}`}>{el.label}</ElementName>
                                            <StageNow>{stage}</StageNow>
                                        </ElementHeader>
                                        <Range
                                            id={`el-${key}`}
                                            type="range"
                                            min={0}
                                            max={100}
                                            value={Math.round(value * 100)}
                                            aria-valuetext={stage}
                                            onChange={(e) => update({ [key]: Number(e.target.value) / 100 })}
                                        />
                                        <StageScale aria-hidden>
                                            {el.stages.map((s) => (
                                                <span key={s.label} style={{ left: `${s.at * 100}%` }}>
                                                    {s.label}
                                                </span>
                                            ))}
                                        </StageScale>
                                    </ElementControl>
                                )
                            })}
                        </Section>

                        <Section aria-labelledby="where-heading">
                            <Heading level={2} data-size="xs" id="where-heading">
                                Where are you?
                            </Heading>
                            <ToggleGroup
                                value={settings.context}
                                onChange={(v) => update({ context: v as ContextKey })}
                                name="context"
                            >
                                {CONTEXT_KEYS.map((key) => (
                                    <ToggleGroup.Item key={key} value={key}>
                                        {CONTEXTS[key].label}
                                    </ToggleGroup.Item>
                                ))}
                            </ToggleGroup>
                            <ContextDescription data-size="sm">
                                {CONTEXTS[settings.context].description}
                            </ContextDescription>
                        </Section>
                    </Column>

                    <SideColumn>
                        <Section aria-labelledby="effects-heading">
                            <Heading level={2} data-size="xs" id="effects-heading">
                                Effects
                            </Heading>
                            {!running && <Hint data-size="sm">Start the soundscape to play effects.</Hint>}
                            {EFFECT_GROUPS.map((group) => (
                                <EffectGroup key={group} role="group" aria-label={group}>
                                    <EffectGroupLabel aria-hidden>{group}</EffectGroupLabel>
                                    <EffectGrid>
                                        {EFFECTS.filter((fx) => fx.group === group).map((fx) => (
                                            <EffectButton
                                                key={fx.key}
                                                type="button"
                                                disabled={!running}
                                                aria-keyshortcuts={fx.shortcut}
                                                onClick={() => fire(fx)}
                                            >
                                                {fx.label}
                                                <Kbd aria-hidden>{fx.shortcut}</Kbd>
                                                {playing[fx.key] && (
                                                    <Progress
                                                        key={playing[fx.key].id}
                                                        $seconds={playing[fx.key].seconds}
                                                        aria-hidden
                                                    />
                                                )}
                                            </EffectButton>
                                        ))}
                                    </EffectGrid>
                                </EffectGroup>
                            ))}
                        </Section>
                    </SideColumn>
                </Body>
            </MainContent>
        </PageContainer>
    )
}
