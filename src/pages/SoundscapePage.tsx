import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import styled from 'styled-components'
import { ToggleGroup } from '@digdir/designsystemet-react'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel, PanelHeader } from '../components/Panel'
import { PageHeader, ToolColumns, WorkArea } from '../components/WorkArea'
import { keyAccessibleName, keyCode } from '../components/keys/keys'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { LibraryRow, toKeyedEntry } from '../services/library'
import { Json } from '../database-generated.types'
import {
    CONTEXTS,
    DEFAULT_SETTINGS,
    EFFECTS,
    ELEMENT_KEYS,
    SCENES,
    STORM,
    elementDef,
    normalizeSettings,
    stageFor,
    stormPosition,
    stormSettings,
    type ContextKey,
    type Effect,
    type ElementGroup,
    type ElementKey,
    type Scene,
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

const Transport = styled.div`
    display: flex;
    align-items: center;
    gap: var(--tm-space-lg);
    flex-wrap: wrap;
`

const VolumeLabel = styled.label`
    display: flex;
    align-items: center;
    gap: var(--tm-space-sm);
    font: var(--tm-type-ui);
    color: var(--tm-ink-muted);
`

const Column = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
    min-width: 0;
`

const SectionTitle = styled.h2`
    margin: 0;
    font: var(--tm-type-title);
`

const Section = styled(Panel)`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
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
    color: var(--tm-ink);
    font-weight: 600;
`

const Range = styled.input`
    width: 100%;
    margin: 0;
    accent-color: var(--tm-action);
`

const StageScale = styled.div`
    position: relative;
    height: 1.2em;
    font-size: 0.75rem;
    color: var(--tm-ink-muted);

    span {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
    }
    span:first-child {
        transform: none;
    }
`

const ContextDescription = styled.p`
    margin: 0;
    font-size: 15px;
    color: var(--tm-ink-muted);
`

// Even rows only for the 12 built-in scenes: 6, 4 or 2 across.
const SceneGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));

    @media (min-width: 1300px) {
        grid-template-columns: repeat(6, minmax(0, 1fr));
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
    border-radius: var(--tm-radius-control);
    cursor: pointer;
    color: var(--tm-ink);
    background: ${(p) => (p.$active ? 'var(--tm-selected-wash)' : 'var(--tm-surface)')};
    border: 1px solid ${(p) => (p.$active ? 'var(--tm-ink)' : 'var(--tm-hairline)')};
    box-shadow: ${(p) => (p.$active ? 'inset 0 0 0 1px var(--tm-ink)' : 'none')};

    &:hover {
        border-color: var(--tm-hairline-strong);
    }
    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }
`

const SceneMeta = styled.span`
    display: block;
    margin-top: 4px;
    font-size: 0.75rem;
    color: var(--tm-ink-muted);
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
    color: var(--tm-ink-muted);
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
    color: var(--tm-ink);
    background: var(--tm-surface);
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-control);
    cursor: pointer;

    &:hover:not(:disabled) {
        border-color: var(--tm-hairline-strong);
        background: var(--tm-surface-hover);
    }
    &:active:not(:disabled) {
        background: var(--tm-surface-active);
    }
    &:disabled {
        cursor: not-allowed;
        opacity: 0.5;
    }
    &:focus-visible {
        outline: 2px solid var(--tm-ink);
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
    border: 1px solid var(--tm-hairline-strong);
    color: var(--tm-ink-muted);
`

// Drains left-to-right over the effect's length, so you can see it playing.
const Progress = styled.span<{ $seconds: number }>`
    position: absolute;
    left: 0;
    bottom: 0;
    height: 3px;
    width: 100%;
    background: var(--tm-playing);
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

const Hint = styled.p`
    margin: 0;
    font-size: 15px;
    color: var(--tm-ink-muted);
`

const StormControl = styled(ElementControl)`
    padding: 12px 14px 8px;
    border-radius: var(--tm-radius-control);
    background: var(--tm-ground);
    border: 1px solid var(--tm-hairline);
`

const StormHint = styled.span`
    font-size: 0.75rem;
    font-weight: 400;
    color: var(--tm-ink-muted);
`

const SubHeading = styled.h3`
    margin: var(--tm-space-sm) 0 0;
    font-size: 0.75rem;
    font-weight: 400;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--tm-ink-muted);
`

const SavedGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 8px;
`

const SavedCard = styled.div`
    position: relative;
    display: flex;

    & > button:first-child {
        flex: 1;
        padding-right: 36px;
    }
`

const DeleteButton = styled.button`
    position: absolute;
    top: 6px;
    right: 6px;
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    font: inherit;
    font-size: 1.1rem;
    line-height: 1;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--tm-ink-muted);
    cursor: pointer;

    &:hover {
        background: var(--tm-surface-hover);
        color: var(--tm-ink);
    }
    &:focus-visible {
        outline: 2px solid var(--tm-ink);
    }
`

const SaveCard = styled.button`
    min-height: 64px;
    padding: 12px;
    font: inherit;
    text-align: left;
    border-radius: var(--tm-radius-control);
    border: 1px dashed var(--tm-hairline-strong);
    background: transparent;
    color: var(--tm-ink-muted);
    cursor: pointer;

    &:hover {
        color: var(--tm-ink);
        border-color: var(--tm-ink-muted);
    }
    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }
`

// A saved scene's key, in the card's corner: blue, because it is a key.
const KeyStub = styled(Link)`
    position: absolute;
    top: 6px;
    right: 6px;
    padding: 1px 6px;
    border: 1px solid var(--tm-key-line);
    border-radius: var(--tm-radius-key);
    background: var(--tm-key-wash);
    color: var(--tm-key);
    font: var(--tm-type-key);
    font-size: 14px;
    font-variant-numeric: var(--tm-numerals);
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
`

const SceneKeyCard = styled.div`
    position: relative;
    display: flex;

    & > button:first-child {
        flex: 1;
        padding-right: 52px;
    }
`

const SaveForm = styled.form`
    grid-column: span 2;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px;
    min-height: 64px;
    border-radius: var(--tm-radius-control);
    border: 1px solid var(--tm-hairline-strong);

    & input {
        flex: 1;
        min-width: 0;
        padding: 8px 10px;
        font: inherit;
        color: inherit;
        background: var(--tm-surface);
        border: 1px solid var(--tm-hairline-strong);
        border-radius: 6px;
    }
    & input:focus-visible {
        outline: 2px solid var(--tm-ink);
    }

    @media (max-width: 600px) {
        grid-column: 1 / -1;
    }
`

const EFFECT_GROUPS = [...new Set(EFFECTS.map((e) => e.group))]
const ELEMENT_GROUPS: { group: ElementGroup; heading: string }[] = [
    { group: 'Weather', heading: 'Weather' },
    { group: 'Surroundings', heading: 'Surroundings' },
]

const SAVED_KEY = 'soundscape-scenes'

const loadSaved = (): Scene[] => {
    try {
        const raw: unknown = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]')
        if (!Array.isArray(raw)) return []
        return raw.flatMap((item) => {
            const settings = normalizeSettings(item?.settings)
            const name = typeof item?.name === 'string' ? item.name.trim().slice(0, 60) : ''
            return settings && name ? [{ name, settings }] : []
        })
    } catch {
        return []
    }
}
const CONTEXT_KEYS = Object.keys(CONTEXTS) as ContextKey[]

const sameSettings = (a: SoundscapeSettings, b: SoundscapeSettings) =>
    a.context === b.context && ELEMENT_KEYS.every((k) => Math.abs(a[k] - b[k]) < 0.005)

const describeScene = (s: SoundscapeSettings) =>
    [
        ...ELEMENT_KEYS.filter((k) => s[k] > 0).map((k) => {
            const el = elementDef(k)
            const stage = stageFor(el.stages, s[k]).toLowerCase()
            return el.noun ? `${stage} ${el.noun}` : stage
        }),
        CONTEXTS[s.context].label.toLowerCase(),
    ].join(' · ')

/** What a saved scene keeps in its library entry. */
type SceneEntryData = { tool: 'sounds'; settings: SoundscapeSettings }

const isSceneEntry = (row: LibraryRow) => (row.data as { tool?: string } | null)?.tool === 'sounds'

const sceneFromEntry = (row: LibraryRow): Scene | null => {
    const settings = normalizeSettings((row.data as Partial<SceneEntryData> | null)?.settings)
    return settings ? { name: row.name, settings } : null
}

const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0

export const SoundscapePage = () => {
    const { user } = useAuth()
    const { campaign } = useCampaign()
    const library = useLibrary()
    const signedIn = !!user

    const [settings, setSettings] = useState<SoundscapeSettings>(DEFAULT_SETTINGS)
    const [volume, setVolume] = useState(0.8)
    const [status, setStatus] = useState<Status>({ kind: 'idle' })
    const engine = useRef<SoundscapeEngine | null>(null)
    const [loadingKeys, setLoadingKeys] = useState<ElementKey[]>([])
    const [loadError, setLoadError] = useState<string | null>(null)
    // Signed out, scenes are kept in this browser.
    const [localSaved, setLocalSaved] = useState<Scene[]>(loadSaved)
    const [saveName, setSaveName] = useState<string | null>(null)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    const [announce, setAnnounce] = useState('')
    const [importHidden, setImportHidden] = useState(false)
    const [importing, setImporting] = useState(false)
    const nameInput = useRef<HTMLInputElement>(null)
    const naming = saveName !== null
    // Opening the save form was a deliberate click, so move focus into it.
    useEffect(() => {
        if (naming) nameInput.current?.focus()
    }, [naming])

    useEffect(() => localStorage.setItem(SAVED_KEY, JSON.stringify(localSaved)), [localSaved])

    useEffect(() => () => engine.current?.dispose(), [])
    useEffect(() => engine.current?.set(settings), [settings])
    useEffect(() => engine.current?.setVolume(volume), [volume])

    // Signed in, your scenes are the campaign's ambiences made here, oldest first.
    const libraryScenes = useMemo(
        () =>
            library.entries
                .filter(isSceneEntry)
                .sort((a, b) => a.created_at.localeCompare(b.created_at))
                .flatMap((row) => {
                    const scene = sceneFromEntry(row)
                    return scene ? [{ row, scene }] : []
                }),
        [library.entries]
    )

    // /soundscape?open=A3 loads a saved scene, once per address.
    const [searchParams] = useSearchParams()
    const openCode = searchParams.get('open')?.toUpperCase() ?? null
    const appliedCode = useRef<string | null>(null)
    const [openError, setOpenError] = useState<string | null>(null)
    useEffect(() => {
        if (!openCode || library.loading || appliedCode.current === openCode) return
        appliedCode.current = openCode
        const row = library.findByCode(openCode)
        const scene = row && isSceneEntry(row) ? sceneFromEntry(row) : null
        if (scene) {
            setSettings(scene.settings)
            setOpenError(null)
        } else {
            setOpenError(`There's no saved scene ${openCode} in this campaign.`)
        }
    }, [openCode, library.loading, library.findByCode])

    // key -> { id, seconds }: id restarts the progress animation on re-trigger.
    const [playing, setPlaying] = useState<Record<string, { id: number; seconds: number }>>({})
    const running = status.kind === 'playing'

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
    }

    const update = (patch: Partial<SoundscapeSettings>) => setSettings((s) => ({ ...s, ...patch }))
    const storm = stormPosition(settings)
    const stormStage = stageFor(STORM.stages, storm.position)

    // --- Saving ----------------------------------------------------------------

    const entryFields = (sceneSettings: SoundscapeSettings) => {
        const data: SceneEntryData = { tool: 'sounds', settings: sceneSettings }
        return {
            description: describeScene(sceneSettings),
            tags: [CONTEXTS[sceneSettings.context].label],
            data: data as unknown as Json,
        }
    }

    // Saving under a name you already used updates that scene and keeps its key.
    const saveToLibrary = async (name: string, sceneSettings: SoundscapeSettings) => {
        const existing = libraryScenes.find(({ row }) => sameName(row.name, name))?.row
        if (existing) return { row: await library.update(existing.id, entryFields(sceneSettings)), updated: true }
        return { row: await library.add({ category: 'A', name, ...entryFields(sceneSettings) }), updated: false }
    }

    const saveScene = async (e: React.FormEvent) => {
        e.preventDefault()
        const name = (saveName ?? '').trim().slice(0, 60)
        if (!name) return
        if (!signedIn) {
            // Same name replaces the old one, so you can update a scene.
            setLocalSaved((list) => [...list.filter((s) => s.name !== name), { name, settings }])
            setSaveName(null)
            return
        }
        setSaving(true)
        setSaveError(null)
        try {
            const { row, updated } = await saveToLibrary(name, settings)
            setAnnounce(`${updated ? 'Updated' : 'Saved as'} ${keyAccessibleName(toKeyedEntry(row))}`)
            setSaveName(null)
        } catch (err) {
            setSaveError(`Couldn't save the scene: ${(err as Error).message}`)
        } finally {
            setSaving(false)
        }
    }

    // --- Importing scenes saved in this browser ---------------------------------

    const showImport = signedIn && !library.loading && localSaved.length > 0 && !importHidden

    const importLocal = async () => {
        setImporting(true)
        setSaveError(null)
        const left: Scene[] = []
        // One at a time, so keys come out in the order the scenes were saved.
        for (const scene of localSaved) {
            try {
                await saveToLibrary(scene.name, scene.settings)
            } catch {
                left.push(scene)
            }
        }
        setLocalSaved(left)
        setImporting(false)
        if (left.length > 0)
            setSaveError(`${left.length} scenes couldn't be added. They're still saved in this browser.`)
        setAnnounce(`Added ${localSaved.length - left.length} scenes to the library`)
    }

    // --- Rendering ---------------------------------------------------------------

    const sceneButton = (scene: Scene) => (
        <SceneButton
            type="button"
            $active={sameSettings(settings, scene.settings)}
            aria-pressed={sameSettings(settings, scene.settings)}
            onClick={() => setSettings(scene.settings)}
        >
            {scene.name}
            <SceneMeta>{describeScene(scene.settings)}</SceneMeta>
        </SceneButton>
    )

    const elementSlider = (key: ElementKey) => {
        const el = elementDef(key)
        const value = settings[key]
        const stage = stageFor(el.stages, value)
        const loading = loadingKeys.includes(key)
        return (
            <ElementControl key={key}>
                <ElementHeader>
                    <ElementName htmlFor={`el-${key}`}>{el.label}</ElementName>
                    <StageNow>
                        {loading && <StormHint>loading… </StormHint>}
                        {stage}
                    </StageNow>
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
    }

    const buttonLabel =
        status.kind === 'playing'
            ? 'Pause'
            : status.kind === 'loading'
            ? `Loading sounds… ${status.total ? `${status.loaded}/${status.total}` : ''}`
            : status.kind === 'paused'
            ? 'Resume'
            : 'Start soundscape'

    const saveTile =
        saveName === null ? (
            <SaveCard
                type="button"
                onClick={() => setSaveName(`My scene ${(signedIn ? libraryScenes : localSaved).length + 1}`)}
            >
                + Save current mix
                <SceneMeta>{describeScene(settings)}</SceneMeta>
            </SaveCard>
        ) : (
            <SaveForm onSubmit={saveScene}>
                <input
                    aria-label="Scene name"
                    value={saveName}
                    maxLength={60}
                    ref={nameInput}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setSaveName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && setSaveName(null)}
                />
                <Button type="submit" disabled={!saveName.trim() || saving}>
                    {saving ? 'Saving…' : 'Save'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setSaveName(null)}>
                    Cancel
                </Button>
            </SaveForm>
        )

    const soundsMissing = (message: string) => (
        <Notice tone="error">
            {message}. The POC sounds aren&apos;t in git; run <code>scripts/fetch-poc-sounds.sh</code> to download them.
        </Notice>
    )

    return (
        <WorkArea>
            <PageHeader
                title="Soundscape"
                description="Set the weather and where you are. The mixing happens behind the scenes."
                actions={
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
                        <Button
                            variant={running ? 'ghost' : 'primary'}
                            onClick={toggle}
                            disabled={status.kind === 'loading'}
                            aria-live="polite"
                        >
                            {buttonLabel}
                        </Button>
                    </Transport>
                }
            />

            <span className="ds-sr-only" role="status">
                {announce}
            </span>

            {openError && <Notice tone="error">{openError}</Notice>}
            {status.kind === 'error' && soundsMissing(status.message)}
            {loadError && soundsMissing(loadError)}

            {showImport && (
                <Panel aria-labelledby="import-heading">
                    <PanelHeader title="Scenes saved in this browser" id="import-heading" />
                    <Hint style={{ marginBottom: 'var(--tm-space-md)' }}>
                        {localSaved.length === 1 ? 'One scene is' : `${localSaved.length} scenes are`} saved only in
                        this browser: {localSaved.map((s) => s.name).join(', ')}. Add{' '}
                        {localSaved.length === 1 ? 'it' : 'them'} to {campaign?.name ?? 'your campaign'} so{' '}
                        {localSaved.length === 1 ? 'it gets a key' : 'each gets a key'} and{' '}
                        {localSaved.length === 1 ? 'is' : 'are'} kept with your account. A scene with the same name as
                        one in your library updates it.
                    </Hint>
                    <Transport>
                        <Button onClick={importLocal} disabled={importing}>
                            {importing ? 'Adding…' : 'Add to library'}
                        </Button>
                        <Button variant="ghost" onClick={() => setImportHidden(true)} disabled={importing}>
                            Not now
                        </Button>
                    </Transport>
                </Panel>
            )}

            <Section aria-labelledby="scenes-heading">
                <SectionTitle id="scenes-heading">Scenes</SectionTitle>
                <SceneGrid>
                    {SCENES.map((scene) => (
                        <Fragment key={scene.name}>{sceneButton(scene)}</Fragment>
                    ))}
                </SceneGrid>

                <SubHeading id="saved-heading">{signedIn ? 'Your scenes, in your library' : 'Your scenes'}</SubHeading>
                <SavedGrid role="group" aria-labelledby="saved-heading">
                    {signedIn
                        ? libraryScenes.map(({ row, scene }) => {
                              const entry = toKeyedEntry(row)
                              return (
                                  <SceneKeyCard key={row.id}>
                                      {sceneButton(scene)}
                                      <KeyStub
                                          to={entry.to}
                                          aria-label={`${keyAccessibleName(entry)}, open in the library`}
                                          title="Open in the library"
                                      >
                                          {keyCode(entry)}
                                      </KeyStub>
                                  </SceneKeyCard>
                              )
                          })
                        : localSaved.map((scene) => (
                              <SavedCard key={scene.name}>
                                  {sceneButton(scene)}
                                  <DeleteButton
                                      type="button"
                                      aria-label={`Delete scene ${scene.name}`}
                                      title="Delete scene"
                                      onClick={() => setLocalSaved((list) => list.filter((s) => s.name !== scene.name))}
                                  >
                                      ×
                                  </DeleteButton>
                              </SavedCard>
                          ))}
                    {saveTile}
                </SavedGrid>
                {saveError && <Notice tone="error">{saveError}</Notice>}
                {!signedIn && (
                    <Hint>
                        Saved in this browser only. Sign in to keep scenes in your campaign library, each with its own
                        key.
                    </Hint>
                )}
            </Section>

            <ToolColumns aside>
                <Column>
                    <Section aria-labelledby="where-heading">
                        <SectionTitle id="where-heading">Where are you?</SectionTitle>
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
                        <ContextDescription>{CONTEXTS[settings.context].description}</ContextDescription>
                    </Section>

                    {ELEMENT_GROUPS.map(({ group, heading }) => (
                        <Section key={group} aria-labelledby={`${group}-heading`}>
                            <SectionTitle id={`${group}-heading`}>{heading}</SectionTitle>
                            {group === 'Weather' && (
                                <StormControl>
                                    <ElementHeader>
                                        <ElementName htmlFor="el-storm">
                                            {STORM.label} <StormHint>moves rain, wind and thunder together</StormHint>
                                        </ElementName>
                                        <StageNow>{storm.custom ? 'Custom mix' : stormStage}</StageNow>
                                    </ElementHeader>
                                    <Range
                                        id="el-storm"
                                        type="range"
                                        min={0}
                                        max={100}
                                        value={Math.round(storm.position * 100)}
                                        aria-valuetext={storm.custom ? `Custom mix, near ${stormStage}` : stormStage}
                                        onChange={(e) => update(stormSettings(Number(e.target.value) / 100))}
                                    />
                                    <StageScale aria-hidden>
                                        {STORM.stages.map((s) => (
                                            <span key={s.label} style={{ left: `${s.at * 100}%` }}>
                                                {s.label}
                                            </span>
                                        ))}
                                    </StageScale>
                                </StormControl>
                            )}
                            {ELEMENT_KEYS.filter((k) => elementDef(k).group === group).map(elementSlider)}
                        </Section>
                    ))}
                </Column>

                <Section aria-labelledby="effects-heading">
                    <SectionTitle id="effects-heading">Effects</SectionTitle>
                    {!running && <Hint>Start the soundscape to play effects.</Hint>}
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
            </ToolColumns>
        </WorkArea>
    )
}
