import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import styled from 'styled-components'
import { Textfield } from '@digdir/designsystemet-react'
import { ArrowDown, ArrowUp, ChevronsLeft, Play, Plus, Trash2, X } from 'lucide-react'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel, PanelHeader } from '../components/Panel'
import { PanelActions, ToolPanel } from '../components/ToolPanel'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'
import { EntryPicker } from '../components/library/EntryPicker'
import { KeyedLink } from '../components/keys/KeyedLink'
import { keyAccessibleName, KeyCategory, keyCode } from '../components/keys/keys'
import { sessionGaps } from '../components/sessions/prep'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { LibraryRow, toKeyedEntry } from '../services/library'
import { EFFECTS } from '../soundscape/definitions'
import {
    addSceneAmbience,
    addSceneEntry,
    createScene,
    deleteScene,
    deleteSession,
    getSession,
    removeSceneAmbience,
    removeSceneEntry,
    reorderSceneAmbiences,
    reorderScenes,
    Scene,
    sceneTitle,
    Session,
    sessionTitle,
    updateScene,
    updateSession,
} from '../services/sessions'

/*
 * Preparing a session: its details, then its scenes in order. Each scene has
 * a title, notes, the ambiences it can play (the first plays when the scene
 * starts), the sound effects it offers and the library entries it uses.
 * Fields save when you leave them; ambiences and entries are picked in a
 * tool panel.
 */

const Stack = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
    max-width: 860px;
`

const Fields = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
`

const DateField = styled.label`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
    font: var(--tm-type-ui);
    font-weight: 500;

    input {
        width: max-content;
        max-width: 100%;
        height: 44px;
        padding: 0 var(--tm-space-md);
        border: 1px solid var(--tm-hairline-strong);
        border-radius: var(--tm-radius-control);
        background: var(--tm-surface);
        color: var(--tm-ink);
        font: var(--tm-type-ui);
        font-weight: 400;
        font-variant-numeric: var(--tm-numerals);
    }

    input:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 1px;
    }
`

const SceneHead = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--tm-space-sm);
    margin-bottom: var(--tm-space-md);

    h2 {
        margin: 0;
        outline: none;
    }
`

const SceneTools = styled.div`
    display: flex;
    gap: var(--tm-space-xs);
`

// Scene titles in prep are Title at 22px.
const SceneTitleField = styled.div`
    input {
        font: var(--tm-type-title);
        font-size: 22px;
    }
`

const SlotLabel = styled.span`
    display: block;
    margin-bottom: var(--tm-space-sm);
`

const Chips = styled.ul`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--tm-space-sm);
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        max-width: 100%;
    }
`

const RemoveButton = styled.button`
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border: none;
    border-radius: var(--tm-radius-control);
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

    @media (max-width: 1279px) {
        width: 44px;
        height: 44px;
    }
`

// Dashed Strong Hairline marks an empty slot you can fill.
const Slot = styled.button`
    display: inline-flex;
    align-items: center;
    gap: var(--tm-space-sm);
    min-height: 40px;
    padding: 0 var(--tm-space-md);
    border: 1px dashed var(--tm-hairline-strong);
    border-radius: var(--tm-radius-control);
    background: transparent;
    color: var(--tm-ink-muted);
    font: var(--tm-type-ui);
    cursor: pointer;

    &:hover {
        color: var(--tm-ink);
        border-color: var(--tm-ink-muted);
        background: var(--tm-surface-hover);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }

    @media (max-width: 1279px) {
        min-height: 44px;
    }
`

const AddScene = styled(Slot)`
    justify-content: center;
    width: 100%;
    min-height: 56px;
`

const EffectGroups = styled.fieldset`
    margin: 0;
    padding: 0;
    border: none;

    legend {
        padding: 0;
    }
`
const EffectGroup = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--tm-space-sm);
    margin-bottom: var(--tm-space-sm);

    > span {
        min-width: 5.5em;
        color: var(--tm-ink-muted);
        font: var(--tm-type-ui);
    }
`
const EffectToggle = styled.label`
    display: inline-flex;
    align-items: center;
    gap: var(--tm-space-xs, 6px);
    min-height: 40px;
    padding: 0 var(--tm-space-md);
    border: 1px solid var(--tm-hairline-strong);
    border-radius: var(--tm-radius-control);
    color: var(--tm-ink-muted);
    font: var(--tm-type-ui);
    cursor: pointer;

    &:has(input:checked) {
        border-color: var(--tm-ink);
        color: var(--tm-ink);
        background: var(--tm-surface-hover);
    }

    &:has(input:focus-visible) {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }

    input {
        margin: 0;
        accent-color: var(--tm-ink);
    }

    @media (max-width: 1279px) {
        min-height: 44px;
    }
`
const FirstTag = styled.span`
    color: var(--tm-ink-muted);
    font: var(--tm-type-ui);
    margin-inline: var(--tm-space-xs, 6px);
`
const Muted = styled.p`
    margin: 0;
    color: var(--tm-ink-muted);
`

const Gaps = styled.ul`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
    margin: 0;
    padding: 0;
    list-style: none;
`

// --- Helpers -----------------------------------------------------------------

/** ISO → the value a datetime-local input wants, in local time. */
const toLocalInput = (iso: string | null) => {
    if (!iso) return ''
    const d = new Date(iso)
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A text value that saves when you leave the field, if it changed. */
const useDraft = (value: string, save: (v: string) => Promise<void>) => {
    const [draft, setDraft] = useState(value)
    const saved = useRef(value)
    useEffect(() => {
        setDraft(value)
        saved.current = value
    }, [value])
    const commit = () => {
        if (draft === saved.current) return
        saved.current = draft
        save(draft)
    }
    return { value: draft, onChange: (e: { target: { value: string } }) => setDraft(e.target.value), onBlur: commit }
}

type PickerState =
    | { kind: 'ambience'; scene: Scene; index: number; selected: string[] }
    | { kind: 'entries'; scene: Scene; index: number; selected: string[] }

// --- Scene -------------------------------------------------------------------

type SceneCardProps = {
    scene: Scene
    index: number
    count: number
    entriesById: Map<string, LibraryRow>
    onSave: (changes: { title?: string; notes?: string }) => Promise<void>
    onAddAmbiences: () => void
    onRemoveAmbience: (entryId: string) => void
    onPlayFirst: (entryId: string) => void
    onSetEffects: (effects: string[] | null) => void
    onAddEntries: () => void
    onRemoveEntry: (entryId: string) => void
    onMove: (by: -1 | 1) => void
    onDelete: () => void
}

const SceneCard = ({
    scene,
    index,
    count,
    entriesById,
    onSave,
    onAddAmbiences,
    onRemoveAmbience,
    onPlayFirst,
    onSetEffects,
    onAddEntries,
    onRemoveEntry,
    onMove,
    onDelete,
}: SceneCardProps) => {
    const title = useDraft(scene.title, (v) => onSave({ title: v }))
    const notes = useDraft(scene.notes, (v) => onSave({ notes: v }))
    const ambiences = scene.ambiences.flatMap((id) => {
        const row = entriesById.get(id)
        return row ? [row] : []
    })
    // No list saved means every effect.
    const offered = new Set(scene.effects ?? EFFECTS.map((fx) => fx.key))
    const toggleEffect = (key: string) => {
        const next = new Set(offered)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        // Every effect ticked goes back to "all", so new effects show up too.
        onSetEffects(next.size === EFFECTS.length ? null : EFFECTS.filter((fx) => next.has(fx.key)).map((fx) => fx.key))
    }
    const effectGroups = [...new Set(EFFECTS.map((fx) => fx.group))]
    const label = `Scene ${index + 1}`
    const headingId = `scene-${index + 1}-heading`
    const uses = scene.entries.flatMap((id) => {
        const row = entriesById.get(id)
        return row ? [row] : []
    })

    return (
        <Panel id={`scene-${index + 1}`} aria-labelledby={headingId}>
            <SceneHead>
                <h2 id={headingId} className="tm-label" tabIndex={-1}>
                    {label}
                </h2>
                <SceneTools>
                    <Button
                        variant="ghost"
                        icon
                        aria-label={`Move ${label.toLowerCase()} up`}
                        disabled={index === 0}
                        onClick={() => onMove(-1)}
                    >
                        <ArrowUp size={18} aria-hidden />
                    </Button>
                    <Button
                        variant="ghost"
                        icon
                        aria-label={`Move ${label.toLowerCase()} down`}
                        disabled={index === count - 1}
                        onClick={() => onMove(1)}
                    >
                        <ArrowDown size={18} aria-hidden />
                    </Button>
                    <Button variant="ghost" icon aria-label={`Delete ${label.toLowerCase()}`} onClick={onDelete}>
                        <Trash2 size={18} aria-hidden />
                    </Button>
                </SceneTools>
            </SceneHead>
            <Fields>
                <SceneTitleField>
                    <Textfield label="Title" placeholder="The inn at the harbour" maxLength={120} {...title} />
                </SceneTitleField>
                <Textfield
                    label="Notes"
                    multiline
                    rows={4}
                    maxLength={20000}
                    placeholder="What happens, what the players can find, what to read out."
                    {...notes}
                />
                <div data-slot="ambience">
                    <SlotLabel className="tm-label">Ambiences</SlotLabel>
                    <Chips>
                        {ambiences.map((row, i) => {
                            const entry = toKeyedEntry(row)
                            return (
                                <li key={row.id}>
                                    <KeyedLink entry={entry} />
                                    {ambiences.length > 1 &&
                                        (i === 0 ? (
                                            <FirstTag>plays first</FirstTag>
                                        ) : (
                                            <RemoveButton
                                                type="button"
                                                aria-label={`Play ${keyAccessibleName(entry)} first in ${label.toLowerCase()}`}
                                                title="Play first"
                                                onClick={() => onPlayFirst(row.id)}
                                            >
                                                <ChevronsLeft size={16} aria-hidden />
                                            </RemoveButton>
                                        ))}
                                    <RemoveButton
                                        type="button"
                                        aria-label={`Remove ${keyAccessibleName(entry)} from ${label.toLowerCase()}`}
                                        title="Remove"
                                        onClick={() => onRemoveAmbience(row.id)}
                                    >
                                        <X size={16} aria-hidden />
                                    </RemoveButton>
                                </li>
                            )
                        })}
                        <li>
                            <Slot type="button" onClick={onAddAmbiences}>
                                <Plus size={16} aria-hidden />
                                {ambiences.length ? 'Add another ambience' : 'Add ambience'}
                            </Slot>
                        </li>
                    </Chips>
                </div>
                <EffectGroups data-slot="effects">
                    <legend>
                        <SlotLabel className="tm-label">Sound effects</SlotLabel>
                    </legend>
                    {effectGroups.map((group) => (
                        <EffectGroup key={group}>
                            <span>{group}</span>
                            {EFFECTS.filter((fx) => fx.group === group).map((fx) => (
                                <EffectToggle key={fx.key}>
                                    <input
                                        type="checkbox"
                                        checked={offered.has(fx.key)}
                                        onChange={() => toggleEffect(fx.key)}
                                    />
                                    {fx.label}
                                </EffectToggle>
                            ))}
                        </EffectGroup>
                    ))}
                </EffectGroups>
                <div>
                    <SlotLabel className="tm-label">Uses</SlotLabel>
                    <Chips>
                        {uses.map((row) => {
                            const entry = toKeyedEntry(row)
                            return (
                                <li key={row.id}>
                                    <KeyedLink entry={entry} />
                                    <RemoveButton
                                        type="button"
                                        aria-label={`Remove ${keyAccessibleName(entry)} from ${label.toLowerCase()}`}
                                        title="Remove"
                                        onClick={() => onRemoveEntry(row.id)}
                                    >
                                        <X size={16} aria-hidden />
                                    </RemoveButton>
                                </li>
                            )
                        })}
                        <li>
                            <Slot type="button" onClick={onAddEntries}>
                                <Plus size={16} aria-hidden />
                                Add from library
                            </Slot>
                        </li>
                    </Chips>
                </div>
            </Fields>
        </Panel>
    )
}

// --- Page --------------------------------------------------------------------

export const SessionPage = () => {
    const { number: numberParam = '' } = useParams()
    const number = Number(numberParam)
    const { user, loading: authLoading } = useAuth()
    const { campaign, loading: campaignLoading } = useCampaign()
    const library = useLibrary()
    const navigate = useNavigate()
    const location = useLocation()

    const [session, setSession] = useState<Session | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [announce, setAnnounce] = useState('')
    const [picker, setPicker] = useState<PickerState | null>(null)
    const [busy, setBusy] = useState(false)

    const campaignId = campaign?.id ?? null

    const load = useCallback(async () => {
        if (!campaignId || !Number.isInteger(number)) {
            setSession(null)
            return
        }
        setSession(await getSession(campaignId, number))
    }, [campaignId, number])

    useEffect(() => {
        if (campaignLoading) return
        let cancelled = false
        setLoading(true)
        load()
            .then(() => !cancelled && setError(null))
            .catch((err: Error) => !cancelled && setError(err.message))
            .finally(() => !cancelled && setLoading(false))
        return () => {
            cancelled = true
        }
    }, [load, campaignLoading])

    // /sessions/4#scene-3 (from a gap notice) goes to that scene once loaded.
    const scrolledFor = useRef<string | null>(null)
    useEffect(() => {
        if (!session || !location.hash || scrolledFor.current === location.hash) return
        scrolledFor.current = location.hash
        const target = document.getElementById(location.hash.slice(1))
        if (!target) return
        target.scrollIntoView({ block: 'start' })
        target.querySelector<HTMLElement>('h2, button')?.focus({ preventScroll: true })
    }, [session, location.hash])

    const entriesById = useMemo(() => new Map(library.entries.map((e) => [e.id, e])), [library.entries])

    // Every change goes to the database, then the session is read again, so
    // what's on screen is what's saved.
    const run = async (work: () => Promise<unknown>, done?: string) => {
        setError(null)
        try {
            await work()
            await load()
            if (done) setAnnounce(done)
        } catch (err) {
            setError((err as Error).message)
        }
    }

    if (authLoading || campaignLoading || (loading && !session)) {
        return (
            <WorkArea>
                <StatusMessage>Loading the session…</StatusMessage>
            </WorkArea>
        )
    }

    if (!user || !session) {
        return (
            <WorkArea>
                <PageHeader title="Session not found" back={{ to: '/sessions', label: 'Sessions' }} />
                {error ? (
                    <Notice tone="error">{error}</Notice>
                ) : (
                    <StatusMessage>
                        {user
                            ? `There's no session ${numberParam} in ${campaign?.name ?? 'this campaign'}.`
                            : 'Sign in to see your sessions.'}
                    </StatusMessage>
                )}
            </WorkArea>
        )
    }

    const s = session
    const gaps = sessionGaps(s)

    const saveSession = (changes: Parameters<typeof updateSession>[1]) =>
        run(() => updateSession(s.id, changes), 'Saved')

    const addScene = async () => {
        const n = s.scenes.length + 1
        await run(() => createScene(s, s.scenes.length), `Scene ${n} added`)
        // Into the new scene's title, once it's on screen.
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`#scene-${n} input`)?.focus())
    }

    const moveScene = async (index: number, by: -1 | 1) => {
        const order = s.scenes.map((sc) => sc.id)
        const [moved] = order.splice(index, 1)
        order.splice(index + by, 0, moved)
        await run(() => reorderScenes(order), `Moved to scene ${index + by + 1}`)
        // Its move button may now be disabled; keep focus on the scene.
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`#scene-${index + by + 1} h2`)?.focus())
    }

    const removeScene = (scene: Scene, index: number) => {
        if (!window.confirm(`Delete ${sceneTitle(scene, index)}? Its notes go with it; library entries stay.`)) return
        return run(async () => {
            await deleteScene(scene.id)
            // Close the gap in the numbering.
            await reorderScenes(s.scenes.filter((sc) => sc.id !== scene.id).map((sc) => sc.id))
        }, `${sceneTitle(scene, index)} deleted`)
    }

    const removeSession = async () => {
        if (!window.confirm(`Delete ${sessionTitle(s)} and its scenes? Library entries stay.`)) return
        setBusy(true)
        try {
            await deleteSession(s.id)
            navigate('/sessions')
        } catch (err) {
            setError((err as Error).message)
            setBusy(false)
        }
    }

    // --- Picker ---------------------------------------------------------------

    const ambiences = library.entries.filter((e) => e.category === 'A')
    const usable = library.entries.filter((e) => e.category !== 'A')

    const applyPicker = async () => {
        if (!picker) return
        const { scene, index, selected } = picker
        setBusy(true)
        await run(
            async () => {
                if (picker.kind === 'ambience') {
                    const added = selected.filter((id) => !scene.ambiences.includes(id))
                    for (const [i, id] of added.entries()) {
                        await addSceneAmbience(scene, id, scene.ambiences.length + i)
                    }
                } else {
                    const added = selected.filter((id) => !scene.entries.includes(id))
                    for (const [i, id] of added.entries()) {
                        await addSceneEntry(scene, id, scene.entries.length + i)
                    }
                }
            },
            picker.kind === 'ambience' ? `Ambiences added to scene ${index + 1}` : `Added to scene ${index + 1}`
        )
        setBusy(false)
        setPicker(null)
    }

    const pickedRows = picker ? picker.selected.flatMap((id) => entriesById.get(id) ?? []) : []
    const newRows = picker
        ? pickedRows.filter((r) =>
              !(picker.kind === 'entries' ? picker.scene.entries : picker.scene.ambiences).includes(r.id)
          )
        : []
    const codes = (rows: LibraryRow[]) =>
        rows.map((r) => `${keyCode({ category: r.category as KeyCategory, number: r.number })} ${r.name}`).join(', ')

    const pickerFooter = picker && (
        <>
            <p className="tm-numerals" aria-live="polite" style={{ margin: 0, color: 'var(--tm-ink-muted)' }}>
                {picker.kind === 'ambience'
                    ? newRows.length > 0
                        ? `Adds ${codes(newRows)} to scene ${picker.index + 1}`
                        : 'Pick the ambiences this scene can play. Run mode switches between them.'
                    : newRows.length > 0
                    ? `Adds ${codes(newRows)} to scene ${picker.index + 1}`
                    : 'Pick what this scene uses.'}
            </p>
            <PanelActions>
                <Button
                    onClick={applyPicker}
                    disabled={busy || newRows.length === 0}
                >
                    {picker.kind === 'ambience' ? 'Add ambiences' : 'Add to scene'}
                </Button>
                <Button variant="ghost" onClick={() => setPicker(null)}>
                    Cancel
                </Button>
            </PanelActions>
        </>
    )

    return (
        <WorkArea>
            <PageHeader
                back={{ to: '/sessions', label: 'Sessions' }}
                eyebrow={<span className="tm-label tm-numerals">Session {s.number}</span>}
                title={s.title.trim() || `Session ${s.number}`}
                actions={
                    s.scenes.length > 0 && (
                        <ButtonLink variant="primary" to={`/run/${s.number}`}>
                            <Play size={18} aria-hidden />
                            Run session
                        </ButtonLink>
                    )
                }
            />
            <span className="ds-sr-only" role="status">
                {announce}
            </span>

            <Stack>
                {error && <Notice tone="error">{error}</Notice>}
                {gaps.length > 0 && (
                    <Gaps aria-label="Gaps in prep">
                        {gaps.map((gap) => (
                            <li key={gap.id}>
                                <Notice action={<a href={gap.to.slice(gap.to.indexOf('#'))}>{gap.action}</a>}>
                                    {gap.message}
                                </Notice>
                            </li>
                        ))}
                    </Gaps>
                )}

                <SessionDetails session={s} onSave={saveSession} />

                {s.scenes.map((scene, i) => (
                    <SceneCard
                        key={scene.id}
                        scene={scene}
                        index={i}
                        count={s.scenes.length}
                        entriesById={entriesById}
                        onSave={(changes) => run(() => updateScene(scene.id, changes), 'Saved')}
                        onAddAmbiences={() =>
                            setPicker({ kind: 'ambience', scene, index: i, selected: [...scene.ambiences] })
                        }
                        onRemoveAmbience={(entryId) =>
                            run(async () => {
                                await removeSceneAmbience(scene.id, entryId)
                                await reorderSceneAmbiences(
                                    scene.id,
                                    scene.ambiences.filter((id) => id !== entryId)
                                )
                            }, `Ambience removed from scene ${i + 1}`)
                        }
                        onPlayFirst={(entryId) =>
                            run(
                                () =>
                                    reorderSceneAmbiences(scene.id, [
                                        entryId,
                                        ...scene.ambiences.filter((id) => id !== entryId),
                                    ]),
                                `Scene ${i + 1} now starts with it`
                            )
                        }
                        onSetEffects={(effects) =>
                            run(() => updateScene(scene.id, { effects }), `Effects saved for scene ${i + 1}`)
                        }
                        onAddEntries={() =>
                            setPicker({ kind: 'entries', scene, index: i, selected: [...scene.entries] })
                        }
                        onRemoveEntry={(entryId) =>
                            run(() => removeSceneEntry(scene.id, entryId), `Removed from scene ${i + 1}`)
                        }
                        onMove={(by) => moveScene(i, by)}
                        onDelete={() => removeScene(scene, i)}
                    />
                ))}

                <AddScene type="button" id="add-scene" onClick={addScene}>
                    <Plus size={18} aria-hidden />
                    Add scene
                </AddScene>

                <Panel aria-labelledby="danger-heading">
                    <PanelHeader title="Delete this session" id="danger-heading" level={2} />
                    <Muted style={{ marginBottom: 'var(--tm-space-lg)' }}>
                        Deletes the session and its scenes. NPCs, places and ambiences stay in the library.
                    </Muted>
                    <Button variant="danger" onClick={removeSession} disabled={busy}>
                        Delete session {s.number}
                    </Button>
                </Panel>
            </Stack>

            {picker && (
                <ToolPanel
                    title={picker.kind === 'ambience' ? 'Add ambiences' : 'Add from library'}
                    eyebrow={`Session ${s.number} · ${sceneTitle(picker.scene, picker.index)}`}
                    onClose={() => setPicker(null)}
                    footer={pickerFooter}
                    fallbackFocus={() =>
                        // The scene's ambience button, else its heading.
                        document.querySelector<HTMLElement>(`#scene-${picker.index + 1} [data-slot=ambience] li:last-child button`) ??
                        document.querySelector<HTMLElement>(`#scene-${picker.index + 1} h2`)
                    }
                >
                    {picker.kind === 'ambience' ? (
                        <EntryPicker
                            legend="Ambiences in your library"
                            multiple
                            entries={ambiences}
                            selected={picker.selected}
                            onChange={(selected) =>
                                // The scene's ambiences stay ticked; remove those on the scene itself.
                                setPicker({ ...picker, selected: [...new Set([...picker.scene.ambiences, ...selected])] })
                            }
                            empty={
                                <>
                                    No ambiences yet. Save a scene in the{' '}
                                    <ButtonLink to="/soundscape" variant="ghost">
                                        Soundscape
                                    </ButtonLink>{' '}
                                    and it shows up here.
                                </>
                            }
                        />
                    ) : (
                        <EntryPicker
                            legend="NPCs, places, maps and shops"
                            multiple
                            entries={usable}
                            selected={picker.selected}
                            onChange={(selected) =>
                                // What the scene already uses stays ticked; remove those on the scene itself.
                                setPicker({ ...picker, selected: [...new Set([...picker.scene.entries, ...selected])] })
                            }
                            empty="Your library is empty. Save names, maps and shops from the tools first."
                        />
                    )}
                </ToolPanel>
            )}
        </WorkArea>
    )
}

const SessionDetails = ({
    session,
    onSave,
}: {
    session: Session
    onSave: (changes: Parameters<typeof updateSession>[1]) => Promise<void>
}) => {
    const title = useDraft(session.title, (v) => onSave({ title: v.trim() }))
    const notes = useDraft(session.notes, (v) => onSave({ notes: v }))
    const when = useDraft(toLocalInput(session.scheduled_at), (v) =>
        onSave({ scheduled_at: v ? new Date(v).toISOString() : null })
    )

    return (
        <Panel aria-labelledby="details-heading">
            <PanelHeader title="Details" id="details-heading" />
            <Fields>
                <Textfield label="Title" placeholder="The drowned bell" maxLength={120} {...title} />
                <DateField>
                    When
                    <input type="datetime-local" {...when} />
                </DateField>
                <Textfield
                    label="Session notes"
                    multiline
                    rows={3}
                    maxLength={20000}
                    placeholder="Where the last session ended, what you want to get to."
                    {...notes}
                />
            </Fields>
        </Panel>
    )
}
