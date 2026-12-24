import React, { useEffect, useId, useRef, useState } from 'react'
import styled from 'styled-components'
import { Pencil, RefreshCw, Star, X } from 'lucide-react'
import { Button } from '../Button'
import { KeyedLink } from '../keys/KeyedLink'
import { KeyedEntry } from '../keys/keys'
import {
    basisKey,
    basisLabel,
    basisPercents,
    MAX_BASIS,
    MAX_SHARE,
    NameBasis,
    nameIdeas,
    sameBasis,
} from '../../mapgen/nameIdeas'
import { PLACES } from '../../names/sources'

/*
 * The cards a confirmed map opens over its top right corner (design boards
 * 24 "a kingdom", 25 "moving a region", 26 "contents" and 26b "splitting a
 * kingdom"). Light cards on the dark map, like the boards. The page owns
 * the edits; these only show them and report what was picked.
 */

// --- Shared ---------------------------------------------------------------------

export const MapCard = styled.section.attrs({ 'data-color-scheme': 'light' })<{ $wide?: boolean }>`
    position: absolute;
    top: var(--map-card-top, 16px);
    right: 16px;
    z-index: 5;
    width: ${(p) => (p.$wide ? '440px' : '360px')};
    max-width: calc(100% - 32px);
    max-height: calc(100% - var(--map-card-top, 16px) - 16px);
    overflow-y: auto;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border-radius: 14px;
    background: var(--tm-surface);
    color: var(--tm-ink);
    box-shadow: var(--tm-shadow-popover);

    /* In the phone's sheet it sits in the flow instead */
    &[data-inline] {
        position: static;
        flex: none;
        width: auto;
        max-width: none;
        max-height: none;
        box-shadow: none;
    }
`

const Head = styled.header`
    display: flex;
    align-items: flex-start;
    gap: 8px;

    > div {
        flex: 1;
        min-width: 0;
    }
    h2 {
        margin: 2px 0 0;
        font: 700 22px / 1.2 var(--tm-font);
        overflow-wrap: anywhere;
    }
`

const Eyebrow = styled.p`
    margin: 0;
    font-size: 13px;
    color: var(--tm-ink-muted);
`

const Close = styled.button`
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin: -10px -10px 0 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--tm-ink-muted);
    cursor: pointer;

    &:hover {
        color: var(--tm-ink);
        background: var(--tm-hairline);
    }
    &:focus-visible {
        outline: 2px solid var(--tm-ink);
    }
`

export const CardHead = ({
    eyebrow,
    title,
    onClose,
}: {
    eyebrow: React.ReactNode
    title: string
    onClose: () => void
}) => (
    <Head>
        <div>
            <Eyebrow>{eyebrow}</Eyebrow>
            <h2>{title}</h2>
        </div>
        <Close type="button" aria-label="Close" onClick={onClose}>
            <X size={18} aria-hidden />
        </Close>
    </Head>
)

const Label = styled.span`
    font-size: 14px;
    color: var(--tm-ink-muted);
`

const Note = styled.p`
    margin: 0;
    font-size: 13px;
    color: var(--tm-ink-muted);
`

const Field = styled.label`
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr);
    align-items: center;
    gap: 10px;

    select {
        min-width: 0;
        min-height: 44px;
        padding: 0 10px;
        border: 1px solid var(--tm-hairline-strong);
        border-radius: var(--tm-radius-control);
        background: var(--tm-surface);
        color: var(--tm-ink);
        font: 600 15px / 1 var(--tm-font);
    }
    select:focus-visible {
        outline: 2px solid var(--tm-ink);
    }
`

const Choices = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
`

const Choice = styled.button<{ $on: boolean }>`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 14px;
    border-radius: 8px;
    border: 1px solid ${(p) => (p.$on ? 'var(--tm-ink)' : 'var(--tm-hairline-strong)')};
    background: ${(p) => (p.$on ? 'var(--tm-ink)' : 'var(--tm-surface)')};
    color: ${(p) => (p.$on ? 'var(--tm-surface)' : 'var(--tm-ink)')};
    font: 700 15px / 1 var(--tm-font);
    cursor: pointer;

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }
`

const Actions = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    > :first-child {
        flex: 1;
    }
`

/** "in the Norse style", or "from a mix of Norse and Arabian". */
export const styleWords = (basis: NameBasis) => {
    const parts = basisPercents(basis)
    if (parts.length <= 1) return `in the ${parts[0]?.label ?? 'Nordic'} style`
    const labels = parts.map((p) => p.label)
    return `from a mix of ${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`
}

/** The current name, two ideas in the same style, and a button for more. */
const NameChoices = ({
    label,
    basis,
    value,
    onPick,
}: {
    label: string
    basis: NameBasis
    value: string
    onPick: (name: string) => void
}) => {
    // The choices stay put while one is picked, so nothing shifts under the
    // pointer; the current name joins them if it isn't one already.
    const [options, setOptions] = useState<string[]>([])
    const more = () => setOptions([value, ...nameIdeas(basis, 2, [value])])
    // New ideas whenever the mix changes, not on every new value picked.
    const key = basisKey(basis)
    useEffect(() => more(), [key])
    const shown = options.includes(value) ? options : [value, ...options.slice(1)]
    const id = useId()

    // Or write one: the field replaces the choices until it's used or cancelled.
    const [writing, setWriting] = useState<string | null>(null)
    const field = useRef<HTMLInputElement>(null)
    const pencil = useRef<HTMLButtonElement>(null)
    const isWriting = writing !== null
    useEffect(() => {
        if (isWriting) field.current?.select()
    }, [isWriting])
    const stopWriting = () => {
        setWriting(null)
        requestAnimationFrame(() => pencil.current?.focus())
    }
    const useWritten = (e: React.FormEvent) => {
        e.preventDefault()
        const name = (writing ?? '').trim().slice(0, 60)
        if (!name) return
        onPick(name)
        stopWriting()
    }

    return (
        <div role="group" aria-labelledby={id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Label id={id}>{label}</Label>
            {isWriting ? (
                <WriteForm onSubmit={useWritten}>
                    <input
                        ref={field}
                        aria-label="Your own name"
                        value={writing}
                        maxLength={60}
                        onChange={(e) => setWriting(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key !== 'Escape') return
                            e.stopPropagation()
                            stopWriting()
                        }}
                    />
                    <Button type="submit" disabled={!writing.trim()}>
                        Use it
                    </Button>
                    <Button variant="ghost" onClick={stopWriting}>
                        Cancel
                    </Button>
                </WriteForm>
            ) : (
                <Choices>
                    {shown.map((name) => (
                        <Choice
                            key={name}
                            type="button"
                            $on={name === value}
                            aria-pressed={name === value}
                            onClick={() => onPick(name)}
                        >
                            {name}
                        </Choice>
                    ))}
                    <Choice type="button" $on={false} aria-label="More names" onClick={more}>
                        <RefreshCw size={15} aria-hidden />
                    </Choice>
                    <Choice ref={pencil} type="button" $on={false} onClick={() => setWriting(value)}>
                        <Pencil size={15} aria-hidden /> Write your own
                    </Choice>
                </Choices>
            )}
        </div>
    )
}

const WriteForm = styled.form`
    display: flex;
    flex-wrap: wrap;
    gap: 6px;

    input {
        flex: 1 1 100%;
        min-width: 0;
        min-height: 44px;
        padding: 0 10px;
        border: 1px solid var(--tm-hairline-strong);
        border-radius: var(--tm-radius-control);
        background: var(--tm-surface);
        color: var(--tm-ink);
        font: 600 15px / 1 var(--tm-font);
    }
    input:focus-visible {
        outline: 2px solid var(--tm-ink);
    }
`

// --- Kingdom (board 24) ------------------------------------------------------------

export type Option = { value: string; label: string }

export const KingdomPanel = ({
    name,
    basis,
    regionsCount,
    cultureName,
    regionNames,
    capital,
    capitals,
    ruler,
    rulers,
    kept,
    keepNote,
    keeping,
    inline,
    onRename,
    onCapital,
    onRuler,
    onKeep,
    onChange,
    onClose,
}: {
    name: string
    basis: NameBasis
    regionsCount: number
    cultureName: string | null
    regionNames: string[]
    capital: string
    capitals: Option[]
    ruler: string
    rulers: Option[]
    kept: KeyedEntry | null
    /** Says what keeping does, or why it can't yet. */
    keepNote: string
    keeping: boolean | null
    inline?: boolean
    onRename: (name: string) => void
    onCapital: (cell: number) => void
    onRuler: (entry: string | null) => void
    onKeep: () => void
    onChange: () => void
    onClose: () => void
}) => (
    <MapCard aria-label={`Kingdom ${name}`} data-inline={inline || undefined}>
        <CardHead
            eyebrow={
                <>
                    Kingdom · {regionsCount === 1 ? '1 region' : `${regionsCount} regions`}
                    {cultureName && ` · ${cultureName}`}
                </>
            }
            title={name}
            onClose={onClose}
        />
        <NameChoices label={`Name, ${styleWords(basis)}`} basis={basis} value={name} onPick={onRename} />
        <Field>
            <Label>Capital</Label>
            <select value={capital} onChange={(e) => onCapital(Number(e.target.value))}>
                {capitals.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
        </Field>
        <Field>
            <Label>Ruler</Label>
            <select value={ruler} onChange={(e) => onRuler(e.target.value || null)}>
                <option value="">Nobody yet</option>
                {rulers.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
        </Field>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <Label>Regions</Label>
            <span style={{ fontSize: 15 }}>{listNames(regionNames)}</span>
        </div>
        <Actions>
            {kept ? (
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Label>Kept as</Label>
                    <KeyedLink entry={kept} dense />
                </span>
            ) : (
                <Button onClick={onKeep} disabled={keeping !== false}>
                    <Star size={16} aria-hidden /> {keeping ? 'Keeping…' : 'Keep this kingdom'}
                </Button>
            )}
            <Button variant="ghost" onClick={onChange}>
                Merge or split
            </Button>
        </Actions>
        {!kept && <Note>{keepNote}</Note>}
    </MapCard>
)

const listNames = (names: string[]) =>
    names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

// --- Merge or split (board 26b) -----------------------------------------------------

const Segmented = styled.div`
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: var(--tm-hairline);
`

const CheckRow = styled.label`
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 0 4px;
    border-top: 1px solid var(--tm-hairline);
    font: 600 15px / 1.3 var(--tm-font);
    cursor: pointer;

    span {
        flex: 1;
    }
    small {
        font-weight: 400;
        color: var(--tm-ink-muted);
    }
    input {
        width: 20px;
        height: 20px;
        accent-color: var(--tm-ink);
    }
`

export const ChangeKingdomPanel = ({
    name,
    basis,
    regions,
    neighbours,
    inline,
    onMerge,
    onSplit,
    onCancel,
}: {
    name: string
    basis: NameBasis
    regions: { id: number; name: string; settlements: number; capital: boolean }[]
    neighbours: { id: number; name: string; regions: number }[]
    inline?: boolean
    onMerge: (other: number) => void
    onSplit: (regionIds: number[], newName: string) => void
    onCancel: () => void
}) => {
    const [mode, setMode] = useState<'merge' | 'split'>('split')
    const [chosen, setChosen] = useState<number[]>([])
    const [other, setOther] = useState<number | null>(neighbours[0]?.id ?? null)
    const [newName, setNewName] = useState(() => nameIdeas(basis, 1, [name])[0] ?? 'New kingdom')
    const canSplit = chosen.length > 0 && chosen.length < regions.length
    const stays = regions.length - chosen.length

    return (
        <MapCard aria-label={`Merge or split ${name}`} data-inline={inline || undefined}>
            <CardHead
                eyebrow={`Kingdom · ${regions.length === 1 ? '1 region' : `${regions.length} regions`}`}
                title={mode === 'split' ? `Split ${name}` : `Merge into ${name}`}
                onClose={onCancel}
            />
            <Segmented role="radiogroup" aria-label="Merge or split">
                {(['merge', 'split'] as const).map((m) => (
                    <Choice
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={mode === m}
                        $on={mode === m}
                        onClick={() => setMode(m)}
                    >
                        {m === 'merge' ? 'Merge' : 'Split'}
                    </Choice>
                ))}
            </Segmented>

            {mode === 'split' ? (
                regions.length < 2 ? (
                    <Note>{name} is a single region, so there’s nothing to split.</Note>
                ) : (
                    <>
                        <Note>
                            Pick the regions that go to the new kingdom. {name} keeps the rest, its capital and key.
                        </Note>
                        <div>
                            {regions.map((r) => (
                                <CheckRow key={r.id}>
                                    <span>
                                        {r.name}{' '}
                                        <small>
                                            · {r.settlements === 1 ? '1 settlement' : `${r.settlements} settlements`}
                                            {r.capital && ' · has the capital, so it stays'}
                                        </small>
                                    </span>
                                    <input
                                        type="checkbox"
                                        disabled={r.capital}
                                        checked={chosen.includes(r.id)}
                                        onChange={(e) =>
                                            setChosen((c) =>
                                                e.target.checked ? [...c, r.id] : c.filter((x) => x !== r.id)
                                            )
                                        }
                                        aria-label={`${r.name} goes to the new kingdom`}
                                    />
                                </CheckRow>
                            ))}
                        </div>
                        <Note>
                            {name} keeps {stays === 1 ? '1 region' : `${stays} regions`}; the new kingdom gets{' '}
                            {chosen.length === 1 ? '1 region' : `${chosen.length} regions`}.
                        </Note>
                        <NameChoices
                            label={`Name the new one, ${styleWords(basis)}`}
                            basis={basis}
                            value={newName}
                            onPick={setNewName}
                        />
                        <Actions>
                            <Button onClick={() => onSplit(chosen, newName)} disabled={!canSplit}>
                                Split in two
                            </Button>
                            <Button variant="ghost" onClick={onCancel}>
                                Cancel
                            </Button>
                        </Actions>
                    </>
                )
            ) : neighbours.length === 0 ? (
                <Note>No kingdom shares a border with {name}, so there’s nothing to merge with.</Note>
            ) : (
                <>
                    <Note>Pick a neighbour. Its regions join {name}; its name and capital go.</Note>
                    <div role="radiogroup" aria-label="Merge with">
                        {neighbours.map((n) => (
                            <CheckRow key={n.id}>
                                <span>
                                    {n.name} <small>· {n.regions === 1 ? '1 region' : `${n.regions} regions`}</small>
                                </span>
                                <input
                                    type="radio"
                                    name="merge-with"
                                    checked={other === n.id}
                                    onChange={() => setOther(n.id)}
                                />
                            </CheckRow>
                        ))}
                    </div>
                    <Actions>
                        <Button onClick={() => other !== null && onMerge(other)} disabled={other === null}>
                            Merge into {name}
                        </Button>
                        <Button variant="ghost" onClick={onCancel}>
                            Cancel
                        </Button>
                    </Actions>
                </>
            )}
        </MapCard>
    )
}

// --- Region (board 25) ------------------------------------------------------------

export const NEW_KINGDOM = 'new'

export const RegionPanel = ({
    name,
    settlements,
    kingdom,
    kingdoms,
    cultureName,
    inline,
    onMove,
    onCulture,
    onClose,
}: {
    name: string
    settlements: React.ReactNode[]
    kingdom: number
    kingdoms: { id: number; name: string; regions: number }[]
    cultureName: string | null
    inline?: boolean
    onMove: (kingdom: number | typeof NEW_KINGDOM) => void
    onCulture?: () => void
    onClose: () => void
}) => (
    <MapCard aria-label={`Region ${name}`} data-inline={inline || undefined}>
        <CardHead
            eyebrow={`Region · ${settlements.length === 1 ? '1 settlement' : `${settlements.length} settlements`}`}
            title={name}
            onClose={onClose}
        />
        <Field>
            <Label>Part of</Label>
            <select
                value={kingdom}
                onChange={(e) => onMove(e.target.value === NEW_KINGDOM ? NEW_KINGDOM : Number(e.target.value))}
            >
                {kingdom === -1 && <option value={-1}>No kingdom</option>}
                {kingdoms.map((k) => (
                    <option key={k.id} value={k.id}>
                        {k.name} · {k.regions === 1 ? '1 region' : `${k.regions} regions`}
                    </option>
                ))}
                <option value={NEW_KINGDOM}>+ A new kingdom with just {name}</option>
            </select>
        </Field>
        {cultureName && (
            <Field as="div">
                <Label>Culture</Label>
                {onCulture ? (
                    <TextButton type="button" onClick={onCulture}>
                        {cultureName}
                    </TextButton>
                ) : (
                    <span style={{ fontWeight: 600 }}>{cultureName}</span>
                )}
            </Field>
        )}
        {settlements.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <Label>Settlements</Label>
                <span
                    style={{ fontSize: 15, display: 'flex', flexWrap: 'wrap', gap: '4px 6px', alignItems: 'baseline' }}
                >
                    {settlements.map((s, i) => (
                        <React.Fragment key={i}>
                            {s}
                            {i < settlements.length - 1 && ','}
                        </React.Fragment>
                    ))}
                </span>
            </div>
        )}
        <Note>Moving a region moves the border. The land and kept places stay as they are.</Note>
    </MapCard>
)

const TextButton = styled.button`
    justify-self: start;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--tm-ink);
    font: 600 15px / 1.3 var(--tm-font);
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }
`

// --- Culture ---------------------------------------------------------------------

const Basis = styled.fieldset`
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;

    legend {
        padding: 0 0 8px;
        font-size: 14px;
        color: var(--tm-ink-muted);
    }
    select {
        min-width: 0;
        min-height: 44px;
        padding: 0 10px;
        border: 1px solid var(--tm-hairline-strong);
        border-radius: var(--tm-radius-control);
        background: var(--tm-surface);
        color: var(--tm-ink);
        font: 600 15px / 1 var(--tm-font);
    }
    select:focus-visible,
    input:focus-visible {
        outline: 2px solid var(--tm-ink);
    }
`

const BasisRow = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 4px 8px;
    padding: 8px;
    border-radius: 10px;
    background: var(--tm-hairline);

    > label {
        grid-column: 1 / -1;
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 14px;
        color: var(--tm-ink-muted);
    }
    input[type='range'] {
        flex: 1;
        min-width: 0;
        min-height: 32px;
        accent-color: var(--tm-ink);
    }
    output {
        min-width: 40px;
        text-align: right;
        font-weight: 700;
        color: var(--tm-ink);
    }
`

const Remove = styled(Close)`
    margin: 0;
`

const Samples = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;

    p {
        margin: 0;
        font: italic 600 16px / 1.5 var(--tm-font);
    }
    > div {
        display: flex;
        align-items: flex-start;
        gap: 8px;
    }
    > div > p {
        flex: 1;
    }
`

const About = styled.label`
    display: flex;
    flex-direction: column;
    gap: 6px;

    textarea {
        min-height: 72px;
        padding: 8px 10px;
        border: 1px solid var(--tm-hairline-strong);
        border-radius: var(--tm-radius-control);
        background: var(--tm-surface);
        color: var(--tm-ink);
        font: 15px / 1.4 var(--tm-font);
        resize: vertical;
    }
    textarea:focus-visible {
        outline: 2px solid var(--tm-ink);
    }
`

const STYLE_GROUPS = ['Real-world inspired', 'Fantasy'] as const

/**
 * A culture: its name, what its names are based on, and a few words about
 * who they are. The mix is tried here first, with sample names, and only
 * renames the map's places when it's used.
 */
export const CulturePanel = ({
    name,
    regionNames,
    unkeptPlaces,
    basis,
    redefined,
    generatedStyle,
    about,
    inline,
    onName,
    onBasis,
    onReset,
    onAbout,
    onClose,
}: {
    name: string
    regionNames: string[]
    unkeptPlaces: number
    basis: NameBasis
    redefined: boolean
    /** The style the map generated it with, to go back to. */
    generatedStyle: string
    about: string | null
    inline?: boolean
    onName: (name: string) => void
    onBasis: (basis: NameBasis) => void
    onReset: () => void
    onAbout: (about: string) => void
    onClose: () => void
}) => {
    const key = basisKey(basis)
    const [draft, setDraft] = useState<NameBasis>(basis)
    // A mix used (or reset) elsewhere replaces the one being tried.
    useEffect(() => setDraft(basis), [key])
    const changed = !sameBasis(draft, basis)
    const percents = basisPercents(draft)

    const [samples, setSamples] = useState<string[]>([])
    const draftKey = basisKey(draft)
    const roll = () => setSamples(nameIdeas(draft, 6))
    useEffect(roll, [draftKey])

    const [aboutDraft, setAboutDraft] = useState(about ?? '')
    useEffect(() => setAboutDraft(about ?? ''), [about])

    const setPart = (i: number, patch: Partial<NameBasis[number]>) =>
        setDraft((d) => d.map((p, j) => (j === i ? { ...p, ...patch } : p)))
    const addPart = () => {
        const used = new Set(draft.map((p) => p.style))
        const next = Object.keys(PLACES).find((k) => !used.has(k) && PLACES[k].group === 'Real-world inspired')
        if (next) setDraft((d) => [...d, { style: next, share: Math.ceil(MAX_SHARE / 2) }])
    }
    const id = useId()
    const places = unkeptPlaces === 1 ? 'its 1 unkept place' : `its ${unkeptPlaces} unkept places`
    const regions = regionNames.length === 1 ? '1 region' : `${regionNames.length} regions`

    return (
        <MapCard aria-label={`Culture ${name}`} data-inline={inline || undefined}>
            <CardHead eyebrow={`Culture · ${regions} · ${basisLabel(basis)}`} title={name} onClose={onClose} />
            <NameChoices label={`Name, ${styleWords(basis)}`} basis={basis} value={name} onPick={onName} />

            <Basis>
                <legend>Based on</legend>
                {draft.map((part, i) => {
                    const label = PLACES[part.style]?.label ?? part.style
                    return (
                        <BasisRow key={i}>
                            <select
                                aria-label={draft.length > 1 ? `Style ${i + 1}` : 'Style'}
                                value={part.style}
                                onChange={(e) => setPart(i, { style: e.target.value })}
                            >
                                {STYLE_GROUPS.map((group) => (
                                    <optgroup key={group} label={group}>
                                        {Object.entries(PLACES)
                                            .filter(([, src]) => src.group === group)
                                            .map(([k, src]) => (
                                                <option
                                                    key={k}
                                                    value={k}
                                                    disabled={k !== part.style && draft.some((p) => p.style === k)}
                                                >
                                                    {src.label}
                                                </option>
                                            ))}
                                    </optgroup>
                                ))}
                            </select>
                            {draft.length > 1 && (
                                <>
                                    <Remove
                                        type="button"
                                        aria-label={`Take out ${label}`}
                                        onClick={() => setDraft((d) => d.filter((_, j) => j !== i))}
                                    >
                                        <X size={18} aria-hidden />
                                    </Remove>
                                    <label>
                                        Share
                                        <input
                                            type="range"
                                            min={1}
                                            max={MAX_SHARE}
                                            step={1}
                                            value={part.share}
                                            aria-valuetext={`${percents[i]?.percent ?? 0}%`}
                                            onChange={(e) => setPart(i, { share: Number(e.target.value) })}
                                        />
                                        <output>{percents[i]?.percent ?? 0}%</output>
                                    </label>
                                </>
                            )}
                        </BasisRow>
                    )
                })}
                {draft.length < MAX_BASIS && (
                    <div>
                        <Button variant="ghost" onClick={addPart}>
                            Mix in another style
                        </Button>
                    </div>
                )}
            </Basis>

            <Samples aria-live="polite">
                <Label id={`${id}-samples`}>{changed ? 'This mix sounds like' : 'Sounds like'}</Label>
                <div>
                    <p aria-labelledby={`${id}-samples`}>{samples.join(', ')}</p>
                    <Remove type="button" aria-label="More sample names" onClick={roll}>
                        <RefreshCw size={16} aria-hidden />
                    </Remove>
                </div>
            </Samples>

            {changed ? (
                <>
                    <Actions>
                        <Button onClick={() => onBasis(draft)}>Use this mix</Button>
                        <Button variant="ghost" onClick={() => setDraft(basis)}>
                            Undo
                        </Button>
                    </Actions>
                    <Note>Renames {places} and its regions. Kept places keep their names.</Note>
                </>
            ) : (
                redefined && (
                    <TextButton type="button" onClick={onReset}>
                        Go back to the generated {PLACES[generatedStyle]?.label ?? 'style'} names
                    </TextButton>
                )
            )}

            <About>
                <Label>Who they are</Label>
                <textarea
                    value={aboutDraft}
                    maxLength={500}
                    placeholder="Customs, faith, what they trade, who they fear…"
                    onChange={(e) => setAboutDraft(e.target.value)}
                    onBlur={() => {
                        if (aboutDraft.trim() !== (about ?? '')) onAbout(aboutDraft.trim())
                    }}
                />
            </About>
        </MapCard>
    )
}

// --- Contents (board 26) -------------------------------------------------------------

export type ContentsTab = 'places' | 'kingdoms' | 'regions' | 'cultures'

const Tabs = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: var(--tm-hairline);

    button {
        flex: 1 1 auto;
        min-height: 40px;
        padding: 0 8px;
        white-space: nowrap;
        border: 0;
        border-radius: 7px;
        background: transparent;
        color: var(--tm-ink);
        font: 700 14px / 1 var(--tm-font);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
    }
    /* Two by two in the phone's sheet */
    section[data-inline] & button {
        flex-basis: calc(50% - 2px);
    }
    button[aria-selected='true'] {
        background: var(--tm-ink);
        color: var(--tm-surface);
    }
    button:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }
`

const Count = styled.span`
    min-width: 20px;
    padding: 2px 6px;
    border-radius: 10px;
    background: #ffc35c;
    color: #2a0f20;
    font-size: 12px;
`

const Row = styled.li`
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 4px 0;
    border-top: 1px solid var(--tm-hairline);

    > div {
        flex: 1;
        min-width: 0;
    }
    strong {
        display: block;
        font-size: 15px;
    }
    em {
        font-style: italic;
        font-weight: 600;
    }
    small {
        display: block;
        font-size: 13px;
        color: var(--tm-ink-muted);
    }
`

const List = styled.ul`
    list-style: none;
    margin: 0;
    padding: 0;
`

const Snippet = styled.small`
    display: -webkit-box !important;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
`

export type ContentsPlace = { cell: number; name: string; detail: string; kept: KeyedEntry | null }
export type ContentsKingdom = { id: number; name: string; detail: string; kept: KeyedEntry | null }
export type ContentsRegion = { id: number; name: string; detail: string }
export type ContentsCulture = {
    id: number
    name: string
    named: boolean
    basis: NameBasis
    regions: number
    about: string | null
}

export const ContentsPanel = ({
    tab,
    onTab,
    places,
    kingdoms,
    regions,
    cultures,
    canKeep,
    inline,
    onPlace,
    onKingdom,
    onRegion,
    onCulture,
    onClose,
}: {
    tab: ContentsTab
    onTab: (tab: ContentsTab) => void
    places: ContentsPlace[]
    kingdoms: ContentsKingdom[]
    regions: ContentsRegion[]
    cultures: ContentsCulture[]
    canKeep: boolean
    inline?: boolean
    onPlace: (cell: number) => void
    onKingdom: (id: number) => void
    onRegion: (id: number) => void
    onCulture: (id: number) => void
    onClose: () => void
}) => {
    const counts: Record<ContentsTab, number> = {
        places: places.filter((p) => !p.kept).length,
        kingdoms: kingdoms.filter((k) => !k.kept).length,
        regions: 0,
        cultures: cultures.filter((c) => !c.named).length,
    }
    const labels: Record<ContentsTab, string> = {
        places: 'Places',
        kingdoms: 'Kingdoms',
        regions: 'Regions',
        cultures: 'Cultures',
    }
    const baseId = useId()

    return (
        <MapCard aria-label="Contents" data-inline={inline || undefined} $wide>
            <CardHead eyebrow="Contents" title="What’s on this map" onClose={onClose} />
            <Tabs role="tablist" aria-label="Contents">
                {(Object.keys(labels) as ContentsTab[]).map((t) => (
                    <button
                        key={t}
                        type="button"
                        role="tab"
                        id={`${baseId}-${t}`}
                        aria-selected={tab === t}
                        aria-controls={`${baseId}-panel`}
                        onClick={() => onTab(t)}
                    >
                        {labels[t]}
                        {counts[t] > 0 && <Count aria-label={`${counts[t]} to name`}>{counts[t]}</Count>}
                    </button>
                ))}
            </Tabs>
            <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={`${baseId}-${tab}`}>
                {tab === 'places' && (
                    <List>
                        {places.length === 0 && <Note>No settlements on this map.</Note>}
                        {places.map((p) => (
                            <Row key={p.cell}>
                                <div>
                                    {p.kept ? <KeyedLink entry={p.kept} dense /> : <strong>{p.name}</strong>}
                                    <small>{p.detail}</small>
                                </div>
                                {!p.kept && canKeep && (
                                    <Button variant="ghost" onClick={() => onPlace(p.cell)}>
                                        Name it
                                    </Button>
                                )}
                            </Row>
                        ))}
                    </List>
                )}
                {tab === 'kingdoms' && (
                    <List>
                        {kingdoms.map((k) => (
                            <Row key={k.id}>
                                <div>
                                    {k.kept ? <KeyedLink entry={k.kept} dense /> : <strong>{k.name}</strong>}
                                    <small>{k.detail}</small>
                                </div>
                                <Button variant="ghost" onClick={() => onKingdom(k.id)}>
                                    {k.kept ? 'Open' : 'Name it'}
                                </Button>
                            </Row>
                        ))}
                    </List>
                )}
                {tab === 'regions' && (
                    <List>
                        {regions.map((r) => (
                            <Row key={r.id}>
                                <div>
                                    <strong>{r.name}</strong>
                                    <small>{r.detail}</small>
                                </div>
                                <Button variant="ghost" onClick={() => onRegion(r.id)}>
                                    Open
                                </Button>
                            </Row>
                        ))}
                    </List>
                )}
                {tab === 'cultures' && (
                    <List>
                        {cultures.map((c) => (
                            <Row key={c.id}>
                                <div>
                                    {c.named ? <strong>{c.name}</strong> : <em>{c.name}</em>}
                                    <small>
                                        {basisLabel(c.basis)} · {c.regions === 1 ? '1 region' : `${c.regions} regions`}
                                    </small>
                                    {c.about && <Snippet>{c.about}</Snippet>}
                                </div>
                                <Button variant="ghost" onClick={() => onCulture(c.id)}>
                                    {c.named ? 'Open' : 'Define'}
                                </Button>
                            </Row>
                        ))}
                    </List>
                )}
            </div>
        </MapCard>
    )
}
