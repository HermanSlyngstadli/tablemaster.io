import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import styled, { css } from 'styled-components'
import {
    DeckIcon,
    DeckSurface,
    DeckTitle,
    Display,
    DisplayNotice,
    Fader,
    Kbd,
    Pad,
    TextButton,
    Well,
    WellHeader,
    WellLabel,
    isFieldKey,
} from '../components/deck/Deck'
import { KeyedLink } from '../components/keys/KeyedLink'
import { keyAccessibleName, keyCode, type KeyedEntry } from '../components/keys/keys'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { LibraryRow, toKeyedEntry } from '../services/library'
import {
    CATEGORIES,
    CHANNELS,
    DEFAULT_CHANNELS,
    LENGTHS,
    lengthRange,
    type CategoryKey,
    type ChannelKey,
    type LengthKey,
    type Source,
} from '../names/sources'
import { bigramSet, buildTables, generateBatch, mergeTables, normalizeName } from '../nameSynthEngine'

/*
 * The Name generator, drawn as a deck (canvas: "Name generator as a deck").
 *
 * Results lead, on the dark display on the left; the settings sit in mixer
 * wells on the right: Kind, Style (keys 1–0), Length and sound, and Fine-tune
 * folded away. Space generates, Previous steps back through earlier batches.
 * Keeping a name makes a library entry with a key (N for people and
 * creatures, L for places), confirmed on the row with a short Undo window.
 */

const COUNT = 16
const HISTORY = 20
const STYLE_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']
const COPIED_MS = 2000
const UNDO_MS = 6000
const NO_BLEND = ''
const SAVED_KEY = 'saved-names'

// People and creatures are NPCs; places are locations.
const LIBRARY_CATEGORY: Record<CategoryKey, 'N' | 'L'> = { people: 'N', places: 'L', creatures: 'N' }

/** What the name generator stores in a library entry's data. */
type NameEntryData = { tool: 'names'; kind: CategoryKey; style: string | null }

const isFromNames = (row: LibraryRow) => (row.data as { tool?: string } | null)?.tool === 'names'

/*
 * Signed out, kept names stay in this browser. Older versions kept only the
 * name, so a name may have no category.
 */
type LocalName = { name: string; category: CategoryKey | null }

/** One generated batch, kept so Previous can step back to it. */
type Batch = { names: string[]; title: string; lowered: { style: string; to: number } | null }

const FAITHFULNESS_WORD: Record<number, string> = { 1: 'Loose', 2: 'Medium', 3: 'True to the style' }

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

const KIND_ICON: Record<CategoryKey, React.ReactNode> = {
    people: (
        <DeckIcon>
            <circle cx="12" cy="8" r="3.8" />
            <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
        </DeckIcon>
    ),
    places: (
        <DeckIcon>
            <path d="M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2z" />
            <path d="M9 4.5v13M15 6.5v13" />
        </DeckIcon>
    ),
    creatures: (
        <DeckIcon>
            <path d="M5.5 5.5 8 8h8l2.5-2.5V14a6.5 6.5 0 0 1-13 0z" />
            <circle cx="9.3" cy="12" r="1.9" />
            <circle cx="14.7" cy="12" r="1.9" />
            <path d="m11.2 15 .8 1.2.8-1.2" />
        </DeckIcon>
    ),
}

// Category colours (DESIGN.md): Sky for places, Ember for people and creatures.
const KIND_COLOUR: Record<CategoryKey, string> = {
    people: 'var(--tm-deck-ember)',
    places: 'var(--tm-deck-sky)',
    creatures: 'var(--tm-deck-ember)',
}

// Rose marks fantasy styles; real-world styles carry no colour.
const groupColour = (source: Source) =>
    source.group === 'Fantasy' ? 'var(--tm-deck-rose)' : source.group === 'Creatures' ? 'var(--tm-deck-ember)' : null

const StarIcon = ({ filled }: { filled?: boolean }) => (
    <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
    >
        <path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" />
    </svg>
)

const CopyIcon = () => (
    <DeckIcon size={17}>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
        <path d="M14.5 4.5v15" />
    </DeckIcon>
)

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

/*
 * Wide: the display on the left, settings on the right. Narrower: Kind and
 * Style first (what you change most), then the names, then the dials.
 */
/*
 * Wide: the deck fills the window. The display stays put on the left and the
 * settings scroll on their own on the right, so turning a dial never moves the
 * names. Narrower: one column that scrolls as a page, with Kind and Style
 * first (what you change most), then the names, then the dials.
 */
const WIDE = '(min-width: 1200px)'

const Surface = styled(DeckSurface)`
    @media ${WIDE} {
        flex: 1 1 0;
        min-height: 640px;
        overflow: hidden;
    }
`

const Layout = styled.div`
    flex: 1 1 auto;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
        'pick'
        'display'
        'tune';
    gap: 16px 22px;

    @media ${WIDE} {
        min-height: 0;
        grid-template-columns: minmax(0, 1fr) 500px;
        grid-template-rows: minmax(0, 1fr);
        grid-template-areas: 'display controls';
    }
`

// On wide screens, Kind, Style and the dials share one column that scrolls by
// itself. Narrower, it steps aside so its parts take their own rows.
const Controls = styled.div`
    display: contents;

    @media ${WIDE} {
        grid-area: controls;
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        /* Room for the wells' edges and focus rings inside the scroll box */
        margin: -4px -10px -4px -4px;
        padding: 4px 10px 4px 4px;
        scrollbar-width: thin;
        scrollbar-color: var(--tm-plum-line) transparent;
    }
`

const PickArea = styled.div`
    grid-area: pick;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
`

const TuneArea = styled.div`
    grid-area: tune;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
`

const DisplayArea = styled.section`
    grid-area: display;
    display: flex;
    flex-direction: column;
    min-width: 0;

    > ${Display} {
        flex: 1 1 auto;
    }

    @media ${WIDE} {
        min-height: 0;

        > ${Display} {
            min-height: 0;
            overflow: hidden;
        }
    }
`

const DisplayHeader = styled.div`
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px 14px;
    padding: 16px 18px 12px 20px;
    border-bottom: 1px solid var(--tm-deck-display-line);

    h2 {
        margin: 0;
        font: 700 22px / 1.25 var(--tm-font);
        color: var(--tm-on-plum);
    }

    p {
        margin: 0;
        font-size: 15px;
        color: var(--tm-on-plum-muted);
    }
`

const HeaderText = styled.div`
    flex: 1 1 200px;
    min-width: 0;
`

const HeaderActions = styled.div`
    display: flex;
    gap: 10px;
`

const NameList = styled.ul`
    list-style: none;
    @media ${WIDE} {
        min-height: 0;
        overflow-y: auto;
    }
    margin: 0;
    padding: 12px 10px;
    flex: 1 1 auto;
    align-content: start;
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 10px;
    row-gap: 2px;

    @media (max-width: 699px) {
        grid-template-columns: 1fr;
        padding: 8px 6px;
    }
`

const rowLit = css`
    background: var(--tm-deck-row-lit);
    box-shadow: inset 0 0 0 1px var(--tm-deck-row-lit-edge);
`

const Row = styled.li<{ $lit: boolean; $error: boolean }>`
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 74px;
    padding: 0 8px 0 18px;
    border-radius: 8px;
    ${(p) => p.$lit && rowLit}
    ${(p) =>
        p.$error &&
        css`
            box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tm-deck-error) 50%, transparent);
        `}

    &:hover,
    &:focus-within {
        ${rowLit}
    }

    /* Wide: all 16 names fit the window without scrolling. Rows give up
       height on shorter windows (about 360px goes to the frame, the display's
       header and its footer). */
    @media ${WIDE} {
        min-height: clamp(48px, calc((100dvh - 360px) / 8), 74px);
    }

    @media (max-width: 699px) {
        min-height: 60px;
        padding-left: 12px;
    }
`

const NameButton = styled.button.attrs({ type: 'button' })<{ $kept: boolean }>`
    flex: 1;
    min-width: 0;
    align-self: stretch;
    display: flex;
    align-items: center;
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--tm-on-plum);
    text-align: left;
    cursor: copy;
    font: ${(p) => (p.$kept ? 700 : 500)} 29px / 1.1 var(--tm-font);
    letter-spacing: -0.005em;

    span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: -2px;
        border-radius: 6px;
    }

    @media ${WIDE} and (max-height: 999px) {
        font-size: 26px;
    }

    @media ${WIDE} and (max-height: 819px) {
        font-size: 23px;
    }

    @media (max-width: 699px) {
        font-size: 24px;
    }
`

const RowButton = styled.button.attrs({ type: 'button' })<{ $plain?: boolean }>`
    flex: none;
    height: 44px;
    min-width: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    background: transparent;
    color: var(--tm-on-plum-muted);
    font: 700 14px / 1 var(--tm-font);
    cursor: pointer;

    ${Row}:hover &,
    ${Row}:focus-within & {
        background: var(--tm-deck-row-button);
        color: var(--tm-on-plum);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 0;
    }

    &:disabled {
        cursor: default;
        opacity: 0.6;
    }
`

// The label next to the star, and the Copy button, show only on the row
// you're pointing at or have focused, so the list reads as names.
const HoverOnly = styled.span`
    display: none;

    ${Row}:hover &,
    ${Row}:focus-within & {
        display: inline;
    }
`

const CopyButton = styled(RowButton)`
    display: none;
    padding: 0 12px;

    ${Row}:hover & {
        display: inline-flex;
    }

    @media (hover: none) {
        ${Row}:hover & {
            display: none;
        }
    }
`

const RowNote = styled.span`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin: 0 4px;
    font-size: 14px;
    color: var(--tm-on-plum-muted);
    white-space: nowrap;
`

const KeptStar = styled.span`
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    color: var(--tm-deck-sky);
`

// A short key chip ("N15") that opens the entry in the library.
const KeyChip = styled(Link)`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    min-width: 44px;
    text-decoration: none;

    span {
        display: inline-flex;
        align-items: center;
        height: 24px;
        padding: 0 7px;
        border-radius: var(--tm-radius-key);
        background: var(--tm-key-wash);
        border: 1px solid var(--tm-key-line);
        color: var(--tm-key);
        font: 700 14px / 1 var(--tm-font);
        font-variant-numeric: var(--tm-numerals);
        white-space: nowrap;
    }

    &:hover span {
        background: var(--tm-key-wash-hover);
        border-color: var(--tm-key-line-hover);
    }

    &:focus-visible {
        outline: none;
    }
    &:focus-visible span {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
`

const Footer = styled.div`
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 14px 20px;
    border-top: 1px solid var(--tm-deck-display-line);
    font-size: 15px;
    color: var(--tm-on-plum-muted);

    ul {
        display: contents;
    }

    li {
        list-style: none;
        max-width: 100%;
    }
`

const FooterLabel = styled.span`
    margin-right: 4px;
`

const Spacer = styled.span`
    flex: 1;
`

const Empty = styled.p`
    margin: 0;
    padding: 24px 20px;
    font-size: 17px;
    color: var(--tm-on-plum-muted);
`

// --- Settings ---------------------------------------------------------------

const PadRow = styled.div`
    display: flex;
    gap: 8px;

    > * {
        flex: 1 1 0;
    }
`

const KindPad = styled(Pad)`
    height: 52px;

    > span {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
    }
`

const StyleGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 8px;

    @media (max-width: 1199px) {
        grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    }

    /* Phones: one row that scrolls sideways, so the names stay near the top */
    @media (max-width: 767px) {
        grid-template-columns: none;
        grid-auto-flow: column;
        grid-auto-columns: 100px;
        overflow-x: auto;
        margin: -4px -14px -6px;
        padding: 4px 14px 8px;
        scrollbar-width: none;
    }
`

const StylePad = styled(Pad)`
    height: 70px;
    padding: 0;
    text-align: left;
`

const StyleKey = styled.span`
    position: absolute;
    top: 6px;
    left: 8px;
    font-size: 13px;
    opacity: 0.85;
`

const StyleDot = styled.span<{ $colour: string }>`
    position: absolute;
    top: 9px;
    right: 9px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: ${(p) => p.$colour};
`

const StyleName = styled.span`
    position: absolute;
    left: 8px;
    right: 6px;
    bottom: 8px;
    font-size: 13px;
    line-height: 1.1;
    hyphens: auto;
`

const GroupTag = styled.span`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: var(--tm-on-plum-muted);

    &::before {
        content: '';
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--dot);
    }
`

const QuietButton = styled.button.attrs({ type: 'button' })`
    min-height: 44px;
    min-width: 44px;
    margin: -10px 0;
    padding: 0 4px;
    border: 0;
    background: transparent;
    color: var(--tm-on-plum-muted);
    font: 500 15px / 1 var(--tm-font);
    cursor: pointer;

    &:hover {
        color: var(--tm-on-plum);
        text-decoration: underline;
        text-underline-offset: 3px;
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 0;
        border-radius: 4px;
    }
`

const Aside = styled.span`
    font-size: 13px;
    color: var(--tm-on-plum-muted);
`

const Faders = styled.div`
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 14px;
`

const TuneToggle = styled.button.attrs({ type: 'button' })`
    margin-top: 14px;
    width: 100%;
    min-height: 48px;
    border: 1px solid var(--tm-plum-line);
    border-radius: 8px;
    background: transparent;
    color: var(--tm-on-plum);
    font: 700 15px / 1.2 var(--tm-font);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 14px;
    text-align: left;
    cursor: pointer;

    &:hover {
        background: var(--tm-deck-row-lit);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }

    > span:nth-of-type(1) {
        font-weight: 400;
        color: var(--tm-on-plum-muted);
    }

    svg:last-child {
        transition: transform 120ms;
    }

    &[aria-expanded='true'] svg:last-child {
        transform: rotate(180deg);
    }
`

const TunePanel = styled.div`
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--tm-plum-line);
`

const Steppers = styled.div`
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
`

const Stepper = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;

    > span {
        font: 700 16px / 1.3 var(--tm-font);
    }

    > div {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    output {
        min-width: 2ch;
        text-align: center;
        font: 700 20px / 1 var(--tm-font);
        font-variant-numeric: var(--tm-numerals);
    }
`

const StepPad = styled(Pad)`
    width: 44px;
    padding: 0;
    font-size: 20px;
`

const SelectField = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;

    label {
        font: 700 16px / 1.3 var(--tm-font);
    }

    select {
        min-height: 44px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid var(--tm-plum-line);
        background: var(--tm-deck-display);
        color: var(--tm-on-plum);
        font: 500 16px / 1 var(--tm-font);
    }

    select:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
`

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const isCategory = (value: unknown): value is CategoryKey =>
    value === 'people' || value === 'places' || value === 'creatures'

const loadSaved = (): LocalName[] => {
    try {
        const parsed = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]')
        if (!Array.isArray(parsed)) return []
        return parsed.flatMap((item): LocalName[] => {
            if (typeof item === 'string') return [{ name: item, category: null }]
            if (item && typeof item.name === 'string')
                return [{ name: item.name, category: isCategory(item.category) ? item.category : null }]
            return []
        })
    } catch {
        return []
    }
}

const copyText = (text: string) => navigator.clipboard?.writeText(text).catch(() => undefined)

const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0

// "16 Elven people", "16 Japanese creatures", but "16 Monsters".
const batchTitle = (kind: CategoryKey, style: Source, count: number) =>
    style.group === 'Creatures'
        ? `${count} ${style.label}`
        : `${count} ${style.label} ${CATEGORIES[kind].label.toLowerCase()}`

const channel = (key: ChannelKey) => CHANNELS.find((c) => c.key === key) ?? CHANNELS[0]

// ---------------------------------------------------------------------------
// Radio pads: a row of pads that acts as one radio group, with arrow keys.
// ---------------------------------------------------------------------------

function RadioPads<T extends string>({
    label,
    value,
    options,
    onChange,
    renderPad,
}: {
    label: string
    value: T
    options: T[]
    onChange: (value: T) => void
    renderPad: (
        option: T,
        props: React.ComponentProps<typeof Pad> & { ref: React.Ref<HTMLButtonElement> }
    ) => React.ReactNode
}) {
    const refs = useRef<(HTMLButtonElement | null)[]>([])
    const onKeyDown = (e: React.KeyboardEvent, index: number) => {
        const step =
            e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        e.preventDefault()
        const next = (index + step + options.length) % options.length
        onChange(options[next])
        refs.current[next]?.focus()
    }
    return (
        <PadRow role="radiogroup" aria-label={label}>
            {options.map((option, i) =>
                renderPad(option, {
                    ref: (el: HTMLButtonElement | null) => {
                        refs.current[i] = el
                    },
                    role: 'radio',
                    'aria-checked': option === value,
                    tabIndex: option === value ? 0 : -1,
                    $lit: option === value,
                    onClick: () => onChange(option),
                    onKeyDown: (e: React.KeyboardEvent) => onKeyDown(e, i),
                })
            )}
        </PadRow>
    )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export const NameGeneratorPage = () => {
    const { user, loading: authLoading } = useAuth()
    const { campaign } = useCampaign()
    const library = useLibrary()
    const signedIn = !!user
    const campaignName = campaign?.name ?? 'your campaign'
    const tuneId = useId()

    const [category, setCategory] = useState<CategoryKey>('people')
    const [source, setSource] = useState(CATEGORIES.people.defaultSource)
    const [blendSource, setBlendSource] = useState(NO_BLEND)
    const [blend, setBlend] = useState(50)
    const [channels, setChannels] = useState(DEFAULT_CHANNELS)
    const [lengthPreset, setLengthPreset] = useState<LengthKey | 'custom'>('medium')
    // Every style shows by default; Fewer folds them to the ten on keys 1–0.
    const [allStyles, setAllStyles] = useState(true)
    const [tuneOpen, setTuneOpen] = useState(false)

    const [history, setHistory] = useState<{ batches: Batch[]; index: number }>({ batches: [], index: -1 })
    const [localSaved, setLocalSaved] = useState<LocalName[]>(loadSaved)
    const [copied, setCopied] = useState<string | null>(null)
    const [justKept, setJustKept] = useState<{ name: string; id: string } | null>(null)
    const [saving, setSaving] = useState<Set<string>>(new Set())
    const [keepError, setKeepError] = useState<string | null>(null)
    const [undoing, setUndoing] = useState(false)
    const [status, setStatus] = useState('')
    const [importHidden, setImportHidden] = useState(false)
    const [importAs, setImportAs] = useState<'people' | 'places'>('people')
    const [importing, setImporting] = useState(false)
    const [importError, setImportError] = useState<string | null>(null)

    const copiedTimer = useRef<number>()
    const keptTimer = useRef<number>()
    useEffect(
        () => () => {
            window.clearTimeout(copiedTimer.current)
            window.clearTimeout(keptTimer.current)
        },
        []
    )

    const sources = CATEGORIES[category].sources
    const sourceKeys = Object.keys(sources)
    const primary = sources[source] ?? sources[CATEGORIES[category].defaultSource]
    const secondary = blendSource ? sources[blendSource] : undefined

    useEffect(() => {
        localStorage.setItem(SAVED_KEY, JSON.stringify(localSaved))
    }, [localSaved])

    // --- Generating -----------------------------------------------------------

    const tablesA = useMemo(() => buildTables(primary.list), [primary])
    const tablesB = useMemo(() => (secondary ? buildTables(secondary.list) : null), [secondary])
    const tables = useMemo(
        () => (tablesB ? mergeTables(tablesA, tablesB, blend / 100) : tablesA),
        [tablesA, tablesB, blend]
    )
    // Never hand back a name that's already in the source lists: with small
    // lists the chain reproduces them verbatim ("Hubro", "Banshee").
    const exclude = useMemo(
        () => new Set(primary.list.concat(secondary?.list ?? []).map(normalizeName)),
        [primary, secondary]
    )
    const { minLen, maxLen } =
        lengthPreset === 'custom'
            ? { minLen: channels.minLen, maxLen: channels.maxLen }
            : lengthRange(primary.list, lengthPreset)

    const sourceBigrams = useMemo(
        () =>
            primary.list
                .concat(secondary?.list ?? [])
                .map(normalizeName)
                .filter(Boolean)
                .map(bigramSet),
        [primary, secondary]
    )

    const generate = useCallback(() => {
        // Faithfulness is a ceiling, not a fixed value: when a list is too
        // small to yield enough *new* names at that order (e.g. 3–4 letter
        // Chinese names, where almost every combination already exists), the
        // rest of the batch is filled at the next looser order.
        const names: string[] = []
        const asked = Math.round(channels.order)
        let lowest = asked
        for (let order = asked; order >= 1 && names.length < COUNT; order--) {
            const batch = generateBatch(
                tables,
                {
                    order,
                    temperature: channels.chaos,
                    vowelFactor: channels.vowels,
                    harshFactor: channels.harsh,
                    rarity: channels.rarity,
                    distinct: channels.distinct,
                    minLen,
                    maxLen,
                    naturalEndings: true,
                    unique: true,
                    exclude: new Set([...exclude, ...names.map(normalizeName)]),
                },
                COUNT - names.length,
                sourceBigrams
            )
            if (batch.names.length > 0) lowest = order
            names.push(...batch.names)
        }
        const label = secondary ? `${primary.label} + ${secondary.label}` : primary.label
        const next: Batch = {
            names,
            title: batchTitle(category, { ...primary, label }, names.length),
            lowered: lowest < asked ? { style: label, to: lowest } : null,
        }
        setHistory((h) => {
            const batches = [...h.batches.slice(0, h.index + 1), next].slice(-HISTORY)
            return { batches, index: batches.length - 1 }
        })
        setCopied(null)
        setStatus(`${names.length} new names`)
    }, [tables, channels, minLen, maxLen, sourceBigrams, exclude, primary, secondary, category])

    // Live results: every settings change makes a fresh batch, including the
    // first render, so the display never starts empty.
    // (Once per settings change: React's dev double-run mustn't add a batch.)
    const lastGenerate = useRef<typeof generate>()
    useEffect(() => {
        if (lastGenerate.current === generate) return
        lastGenerate.current = generate
        generate()
    }, [generate])

    const batch = history.batches[history.index] as Batch | undefined
    const results = batch?.names ?? []
    const canGoBack = history.index > 0

    const previous = () => {
        if (!canGoBack) return
        setHistory((h) => ({ ...h, index: Math.max(0, h.index - 1) }))
        setStatus('Previous batch of names')
    }

    // --- Settings -------------------------------------------------------------

    const changeCategory = (next: CategoryKey) => {
        if (next === category) return
        setCategory(next)
        // Same language in the new kind (Elven people → Elven places), when it has it.
        setSource((current) => (current in CATEGORIES[next].sources ? current : CATEGORIES[next].defaultSource))
        setBlendSource(NO_BLEND)
    }

    const changeSource = (next: string) => {
        setSource(next)
        if (blendSource === next) setBlendSource(NO_BLEND)
    }

    const setChannel = (key: ChannelKey, value: number) => {
        const isLength = key === 'minLen' || key === 'maxLen'
        // Touching a length switches to a custom range, starting from
        // whatever the preset currently resolves to.
        if (isLength) setLengthPreset('custom')
        setChannels((prev) => {
            const next = isLength ? { ...prev, minLen, maxLen, [key]: value } : { ...prev, [key]: value }
            if (key === 'minLen' && value > next.maxLen) next.maxLen = value
            if (key === 'maxLen' && value < next.minLen) next.minLen = value
            return next
        })
    }

    const resetTuning = () => {
        setChannels(DEFAULT_CHANNELS)
        setLengthPreset('medium')
        setBlendSource(NO_BLEND)
        setBlend(50)
    }

    // --- Shortcuts: Space generates, 1–0 pick a style --------------------------

    const shortcuts = useRef<{ generate: () => void; pick: (i: number) => void }>()
    shortcuts.current = {
        generate,
        pick: (i: number) => {
            const key = sourceKeys[i]
            if (key) changeSource(key)
        },
    }

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey || isFieldKey(e.target)) return
            const target = e.target as HTMLElement | null
            if (e.key === ' ' || e.code === 'Space') {
                // Space on a button, link or menu belongs to that control.
                if (target?.closest('button, a, summary, [role="dialog"]')) return
                e.preventDefault()
                if (!e.repeat) shortcuts.current?.generate()
                return
            }
            const digit = STYLE_KEYS.indexOf(e.key)
            if (digit >= 0 && !e.repeat) {
                e.preventDefault()
                shortcuts.current?.pick(digit)
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [])

    // --- Copying --------------------------------------------------------------

    const copy = (name: string) => {
        copyText(name)
        setCopied(name)
        setStatus(`Copied ${name}`)
        window.clearTimeout(copiedTimer.current)
        copiedTimer.current = window.setTimeout(() => setCopied(null), COPIED_MS)
    }

    // --- Keeping --------------------------------------------------------------

    // Names this tool kept in the current campaign, most recent first.
    const libraryKept = useMemo(
        () => library.entries.filter(isFromNames).sort((a, b) => b.created_at.localeCompare(a.created_at)),
        [library.entries]
    )

    // Any entry of the right category with this name counts as kept, so the
    // same name isn't kept twice even if it was added some other way.
    const libraryEntryFor = (name: string) =>
        library.entries.find((e) => e.category === LIBRARY_CATEGORY[category] && sameName(e.name, name))

    // style is null for names imported from this browser, whose style wasn't kept.
    const saveToLibrary = (name: string, kind: CategoryKey, style: string | null) => {
        const data: NameEntryData = { tool: 'names', kind, style }
        const tags = [style ? CATEGORIES[kind].sources[style]?.label : null, kind === 'creatures' ? 'Creature' : null]
        return library.add({
            category: LIBRARY_CATEGORY[kind],
            name,
            tags: tags.filter((t): t is string => !!t),
            data,
        })
    }

    const keep = async (name: string) => {
        setSaving((s) => new Set(s).add(name))
        setKeepError(null)
        try {
            const row = await saveToLibrary(name, category, source)
            setStatus(`Kept as ${keyAccessibleName(toKeyedEntry(row))}`)
            setJustKept({ name, id: row.id })
            window.clearTimeout(keptTimer.current)
            keptTimer.current = window.setTimeout(() => setJustKept(null), UNDO_MS)
        } catch {
            setKeepError(name)
            setStatus(`Couldn't keep ${name}`)
        } finally {
            setSaving((s) => {
                const next = new Set(s)
                next.delete(name)
                return next
            })
        }
    }

    const undoKeep = async () => {
        if (!justKept) return
        setUndoing(true)
        window.clearTimeout(keptTimer.current)
        try {
            await library.remove(justKept.id)
            setStatus(`${justKept.name} is no longer kept`)
            setJustKept(null)
        } catch {
            setStatus(`Couldn't undo. ${justKept.name} is still kept.`)
        } finally {
            setUndoing(false)
        }
    }

    const toggleLocal = (name: string) => {
        const kept = localSaved.some((n) => n.name === name)
        setLocalSaved((prev) => (kept ? prev.filter((n) => n.name !== name) : [...prev, { name, category }]))
        setStatus(kept ? `${name} is no longer kept` : `Kept ${name} in this browser`)
    }

    // --- Importing names kept in this browser ----------------------------------

    const showImport = signedIn && !authLoading && !library.loading && localSaved.length > 0 && !importHidden
    const unmarked = localSaved.filter((n) => n.category === null).length

    const importLocal = async () => {
        setImporting(true)
        setImportError(null)
        const left: LocalName[] = []
        let added = 0
        // One at a time, so keys come out in the order the names were kept.
        for (const item of localSaved) {
            const kind = item.category ?? importAs
            const exists = library.entries.some(
                (e) => e.category === LIBRARY_CATEGORY[kind] && sameName(e.name, item.name)
            )
            if (exists) continue
            try {
                await saveToLibrary(item.name, kind, null)
                added++
            } catch {
                left.push(item)
            }
        }
        // Only what failed stays in this browser.
        setLocalSaved(left)
        setImporting(false)
        if (left.length > 0)
            setImportError(`${left.length} names couldn't be added. They're still kept in this browser.`)
        setStatus(`Added ${added} names to the library`)
    }

    // --- Rendering: one name -------------------------------------------------

    const renderRow = (name: string) => {
        const isCopied = copied === name
        const failed = keepError === name
        const copyBtn = (
            <CopyButton tabIndex={-1} aria-hidden onClick={() => copy(name)}>
                <CopyIcon />
                Copy
            </CopyButton>
        )

        if (!signedIn) {
            const kept = localSaved.some((n) => n.name === name)
            return (
                <Row key={name} $lit={false} $error={false}>
                    <NameButton $kept={kept} aria-label={`Copy ${name}`} onClick={() => copy(name)}>
                        <span>{name}</span>
                    </NameButton>
                    {isCopied ? <RowNote>Copied</RowNote> : copyBtn}
                    <RowButton
                        aria-pressed={kept}
                        aria-label={kept ? `Kept ${name}` : `Keep ${name}`}
                        title={kept ? 'Kept in this browser. Press to remove.' : 'Keep in this browser'}
                        onClick={() => toggleLocal(name)}
                        style={kept ? { color: 'var(--tm-deck-sky)' } : undefined}
                    >
                        <StarIcon filled={kept} />
                        {!kept && <HoverOnly>Keep</HoverOnly>}
                    </RowButton>
                </Row>
            )
        }

        const row = libraryEntryFor(name)
        const entry = row && toKeyedEntry(row)
        const fresh = !!row && justKept?.id === row.id
        return (
            <Row key={name} $lit={fresh || failed} $error={failed}>
                <NameButton $kept={!!entry} aria-label={`Copy ${name}`} onClick={() => copy(name)}>
                    <span>{name}</span>
                </NameButton>
                {isCopied ? <RowNote>Copied</RowNote> : !entry && copyBtn}
                {entry && fresh && (
                    <RowNote>
                        Kept as
                        <KeyedChip entry={entry} />
                        <TextButton onClick={undoKeep} disabled={undoing}>
                            Undo
                        </TextButton>
                    </RowNote>
                )}
                {entry && !fresh && <KeyedChip entry={entry} />}
                {entry ? (
                    <KeptStar title={`Kept as ${keyCode(entry)}`}>
                        <StarIcon filled />
                    </KeptStar>
                ) : (
                    <RowButton
                        aria-label={`Keep ${name}`}
                        title={`Keep as ${
                            LIBRARY_CATEGORY[category] === 'L' ? 'a place' : 'a person'
                        } in ${campaignName}`}
                        disabled={saving.has(name)}
                        onClick={() => keep(name)}
                    >
                        <StarIcon filled={saving.has(name)} />
                        <HoverOnly>{saving.has(name) ? 'Keeping…' : 'Keep'}</HoverOnly>
                    </RowButton>
                )}
            </Row>
        )
    }

    // --- Rendering: the footer of kept names ----------------------------------

    const FOOTER_MAX = 6
    const renderFooter = () => {
        if (signedIn) {
            if (library.loading) return null
            if (libraryKept.length === 0)
                return (
                    <Footer>
                        <span>
                            Nothing kept in {campaignName} yet. Star a name to keep it. It gets a key, like{' '}
                            {LIBRARY_CATEGORY[category]}1, and shows up in your library.
                        </span>
                    </Footer>
                )
            const shown = libraryKept.slice(0, FOOTER_MAX)
            const more = libraryKept.length - shown.length
            return (
                <Footer>
                    <FooterLabel id="kept-label">Kept in {campaignName}</FooterLabel>
                    <ul aria-labelledby="kept-label">
                        {shown.map((row) => (
                            <li key={row.id}>
                                <KeyedLink entry={toKeyedEntry(row)} dense />
                            </li>
                        ))}
                    </ul>
                    {more > 0 && (
                        <Link to="/library" style={{ color: 'var(--tm-on-plum-muted)' }}>
                            {more} more in the library
                        </Link>
                    )}
                    <Spacer />
                    <TextButton
                        onClick={() => {
                            copyText(libraryKept.map((e) => e.name).join('\n'))
                            setStatus('Copied all kept names')
                        }}
                    >
                        Copy all kept
                    </TextButton>
                </Footer>
            )
        }

        if (localSaved.length === 0)
            return (
                <Footer>
                    <span>
                        Nothing kept yet. Star a name to keep it in this browser.{' '}
                        <Link to="/admin/login" style={{ color: 'var(--tm-on-plum)' }}>
                            Sign in
                        </Link>{' '}
                        to keep names in a campaign, each with its own key.
                    </span>
                </Footer>
            )
        return (
            <Footer>
                <FooterLabel>Kept in this browser</FooterLabel>
                <span style={{ color: 'var(--tm-on-plum)' }}>{localSaved.map((n) => n.name).join(', ')}</span>
                <Spacer />
                <TextButton
                    onClick={() => {
                        copyText(localSaved.map((n) => n.name).join('\n'))
                        setStatus('Copied all kept names')
                    }}
                >
                    Copy all
                </TextButton>
                <TextButton
                    onClick={() => {
                        setLocalSaved([])
                        setStatus('Cleared kept names')
                    }}
                >
                    Clear
                </TextButton>
            </Footer>
        )
    }

    // --- Rendering: the page --------------------------------------------------

    const lengthWord =
        lengthPreset === 'custom' ? `${minLen} to ${maxLen} letters` : `${LENGTHS[lengthPreset].label} length`
    const shortfall = batch && results.length < COUNT

    // Ten styles on keys 1–0; the rest behind "more". A chosen style past the
    // first ten stays visible, so the lit pad never hides.
    const visibleStyles = allStyles
        ? sourceKeys
        : sourceKeys.slice(0, 10).concat(sourceKeys.indexOf(source) >= 10 ? [source] : [])
    const hiddenCount = sourceKeys.length - 10
    const primaryGroup = groupColour(primary)

    return (
        <Surface>
            <DeckTitle title="Name generator" subtitle="Names in your campaign’s style" />

            {/* One short announcement per batch, copy or keep, instead of
                reading out every name. */}
            <span className="ds-sr-only" role="status">
                {status}
            </span>

            <Layout>
                <DisplayArea aria-labelledby="results-heading">
                    <Display>
                        <DisplayHeader>
                            <HeaderText>
                                <h2 id="results-heading">{batch?.title ?? 'Names'}</h2>
                                <p>{lengthWord} · Click a name to copy it</p>
                            </HeaderText>
                            <HeaderActions>
                                <Pad
                                    style={{ height: 60 }}
                                    aria-label="Show the previous batch of names"
                                    disabled={!canGoBack}
                                    onClick={previous}
                                >
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                                        <DeckIcon size={18}>
                                            <path d="m15 6-6 6 6 6" />
                                        </DeckIcon>
                                        Previous
                                    </span>
                                </Pad>
                                <Pad
                                    $lit
                                    style={{ height: 60, padding: '0 20px' }}
                                    aria-keyshortcuts="Space"
                                    onClick={generate}
                                >
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 19 }}>
                                        <DeckIcon size={22}>
                                            <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
                                            <path d="M19.5 4.5v4.5H15" />
                                        </DeckIcon>
                                        Generate
                                        <Kbd $onLit>Space</Kbd>
                                    </span>
                                </Pad>
                            </HeaderActions>
                        </DisplayHeader>

                        {showImport && (
                            <DisplayNotice>
                                <div>
                                    <strong>
                                        {localSaved.length === 1 ? 'One name is' : `${localSaved.length} names are`}{' '}
                                        kept only in this browser
                                    </strong>
                                    : {localSaved.map((n) => n.name).join(', ')}. Add{' '}
                                    {localSaved.length === 1 ? 'it' : 'them'} to {campaignName} so{' '}
                                    {localSaved.length === 1 ? 'it gets a key' : 'each gets a key'}.
                                </div>
                                {unmarked > 0 && (
                                    <SelectField style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <label htmlFor="import-as" style={{ fontSize: 15, fontWeight: 500 }}>
                                            {unmarked === localSaved.length
                                                ? 'Keep them as'
                                                : `Keep ${unmarked} unsorted as`}
                                        </label>
                                        <select
                                            id="import-as"
                                            value={importAs}
                                            onChange={(e) => setImportAs(e.target.value as 'people' | 'places')}
                                        >
                                            <option value="people">People (N)</option>
                                            <option value="places">Places (L)</option>
                                        </select>
                                    </SelectField>
                                )}
                                <Pad $lit onClick={importLocal} disabled={importing}>
                                    {importing ? 'Adding…' : 'Add to library'}
                                </Pad>
                                <TextButton onClick={() => setImportHidden(true)} disabled={importing}>
                                    Not now
                                </TextButton>
                            </DisplayNotice>
                        )}
                        {importError && (
                            <DisplayNotice $tone="error" role="alert">
                                <div>
                                    <strong>{importError}</strong>
                                </div>
                            </DisplayNotice>
                        )}

                        {keepError && (
                            <DisplayNotice $tone="error" role="alert">
                                <div>
                                    <strong>Couldn’t keep {keepError}</strong> Check your connection. The name is still
                                    here.
                                </div>
                                <TextButton onClick={() => keep(keepError)}>Try again</TextButton>
                                <TextButton onClick={() => setKeepError(null)}>Dismiss</TextButton>
                            </DisplayNotice>
                        )}

                        {batch?.lowered && (
                            <DisplayNotice>
                                <div>
                                    <strong>{batch.lowered.style} is running out of new names.</strong> Faithfulness was
                                    lowered to {FAITHFULNESS_WORD[batch.lowered.to]} so you still get fresh ones.
                                </div>
                            </DisplayNotice>
                        )}

                        {results.length > 0 && <NameList>{results.map(renderRow)}</NameList>}

                        {shortfall && (
                            <Empty>
                                {results.length === 0
                                    ? 'No names fit these settings.'
                                    : `Only ${results.length} names fit these settings.`}{' '}
                                Try another length, or lower Faithfulness, Originality or Rarity under Fine-tune.
                            </Empty>
                        )}

                        {renderFooter()}
                    </Display>
                </DisplayArea>

                <Controls>
                    <PickArea>
                        <Well>
                            <WellHeader>
                                <WellLabel id="kind-label">Kind</WellLabel>
                            </WellHeader>
                            <RadioPads<CategoryKey>
                                label="Kind"
                                value={category}
                                options={Object.keys(CATEGORIES) as CategoryKey[]}
                                onChange={changeCategory}
                                renderPad={(kind, { ref, ...props }) => (
                                    <KindPad key={kind} ref={ref} {...props}>
                                        <span>
                                            <span
                                                style={{
                                                    color: kind === category ? 'inherit' : KIND_COLOUR[kind],
                                                    display: 'flex',
                                                }}
                                            >
                                                {KIND_ICON[kind]}
                                            </span>
                                            {CATEGORIES[kind].label}
                                        </span>
                                    </KindPad>
                                )}
                            />
                        </Well>

                        <Well>
                            <WellHeader>
                                <WellLabel id="style-label">Style</WellLabel>
                                {primaryGroup && (
                                    <GroupTag style={{ '--dot': primaryGroup } as React.CSSProperties}>
                                        {primary.group}
                                    </GroupTag>
                                )}
                                <Spacer />
                                {hiddenCount > 0 && (
                                    <QuietButton aria-expanded={allStyles} onClick={() => setAllStyles((v) => !v)}>
                                        {allStyles ? 'Fewer' : `${hiddenCount} more`}
                                    </QuietButton>
                                )}
                            </WellHeader>
                            <StyleGrid role="group" aria-labelledby="style-label">
                                {visibleStyles.map((key) => {
                                    const s = sources[key]
                                    const index = sourceKeys.indexOf(key)
                                    const shortcut = STYLE_KEYS[index]
                                    const dot = key === source ? 'var(--tm-plum)' : groupColour(s)
                                    return (
                                        <StylePad
                                            key={key}
                                            $lit={key === source}
                                            $edge={groupColour(s) ?? undefined}
                                            aria-pressed={key === source}
                                            aria-keyshortcuts={shortcut}
                                            onClick={() => changeSource(key)}
                                        >
                                            {shortcut && <StyleKey aria-hidden>{shortcut}</StyleKey>}
                                            {dot && <StyleDot aria-hidden $colour={dot} />}
                                            <StyleName>{s.label}</StyleName>
                                        </StylePad>
                                    )
                                })}
                            </StyleGrid>
                        </Well>
                    </PickArea>

                    <TuneArea>
                        <Well>
                            <WellHeader>
                                <WellLabel>Length and sound</WellLabel>
                                <Spacer />
                                <Aside>
                                    {minLen} to {maxLen} letters
                                </Aside>
                            </WellHeader>
                            <RadioPads<LengthKey>
                                label="Length"
                                value={lengthPreset === 'custom' ? ('' as LengthKey) : lengthPreset}
                                options={Object.keys(LENGTHS) as LengthKey[]}
                                onChange={setLengthPreset}
                                renderPad={(key, { ref, tabIndex, ...props }) => (
                                    <Pad
                                        key={key}
                                        ref={ref}
                                        {...props}
                                        // A custom length leaves no preset lit; keep the first reachable by Tab.
                                        tabIndex={lengthPreset === 'custom' ? (key === 'short' ? 0 : -1) : tabIndex}
                                    >
                                        {LENGTHS[key].label}
                                    </Pad>
                                )}
                            />
                            <Faders>
                                <Fader
                                    id="ng-sound"
                                    label="Sound"
                                    from="Soft"
                                    to="Hard"
                                    min={channel('harsh').min}
                                    max={channel('harsh').max}
                                    step={channel('harsh').step}
                                    value={channels.harsh}
                                    onChange={(v) => setChannel('harsh', v)}
                                />
                                <Fader
                                    id="ng-surprise"
                                    label="Surprise"
                                    from="Familiar"
                                    to="Surprising"
                                    min={channel('chaos').min}
                                    max={channel('chaos').max}
                                    step={channel('chaos').step}
                                    value={channels.chaos}
                                    onChange={(v) => setChannel('chaos', v)}
                                />
                            </Faders>

                            <TuneToggle
                                aria-expanded={tuneOpen}
                                aria-controls={tuneId}
                                onClick={() => setTuneOpen((v) => !v)}
                            >
                                <DeckIcon size={18}>
                                    <circle cx="12" cy="12" r="3" />
                                    <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6" />
                                </DeckIcon>
                                Fine-tune
                                <span>Faithfulness, originality, rarity, vowels</span>
                                <Spacer />
                                <DeckIcon size={18}>
                                    <path d="m6 9 6 6 6-6" />
                                </DeckIcon>
                            </TuneToggle>

                            {tuneOpen && (
                                <TunePanel id={tuneId}>
                                    <div
                                        style={{ display: 'flex', justifyContent: 'flex-end', margin: '-10px 0 -6px' }}
                                    >
                                        <TextButton onClick={resetTuning}>Reset to {primary.label}</TextButton>
                                    </div>
                                    <Steppers>
                                        {(
                                            [
                                                ['minLen', 'Shortest', minLen],
                                                ['maxLen', 'Longest', maxLen],
                                            ] as const
                                        ).map(([key, label, value]) => {
                                            const c = channel(key)
                                            return (
                                                <Stepper key={key} role="group" aria-label={label}>
                                                    <span aria-hidden>{label}</span>
                                                    <div>
                                                        <StepPad
                                                            aria-label={`Fewer letters, ${label.toLowerCase()}`}
                                                            disabled={value <= c.min}
                                                            onClick={() => setChannel(key, value - 1)}
                                                        >
                                                            −
                                                        </StepPad>
                                                        <output aria-live="polite">{value}</output>
                                                        <StepPad
                                                            aria-label={`More letters, ${label.toLowerCase()}`}
                                                            disabled={value >= c.max}
                                                            onClick={() => setChannel(key, value + 1)}
                                                        >
                                                            +
                                                        </StepPad>
                                                    </div>
                                                </Stepper>
                                            )
                                        })}
                                    </Steppers>
                                    <Fader
                                        id="ng-order"
                                        label="Faithfulness"
                                        caption="How closely names follow the source. Lowered for you if a style runs out of new names."
                                        from="Loose"
                                        to="True to the style"
                                        min={1}
                                        max={3}
                                        step={1}
                                        value={channels.order}
                                        onChange={(v) => setChannel('order', v)}
                                    />
                                    <Fader
                                        id="ng-distinct"
                                        label="Originality"
                                        caption={channel('distinct').caption}
                                        from="May echo real names"
                                        to="Always new"
                                        min={channel('distinct').min}
                                        max={channel('distinct').max}
                                        step={channel('distinct').step}
                                        value={channels.distinct}
                                        onChange={(v) => setChannel('distinct', v)}
                                    />
                                    <Fader
                                        id="ng-rarity"
                                        label="Rarity"
                                        caption={channel('rarity').caption}
                                        from="Common letters"
                                        to="Unusual letters"
                                        min={channel('rarity').min}
                                        max={channel('rarity').max}
                                        step={channel('rarity').step}
                                        value={channels.rarity}
                                        onChange={(v) => setChannel('rarity', v)}
                                    />
                                    <Fader
                                        id="ng-vowels"
                                        label="Vowels"
                                        caption="More or fewer vowels, like a, e, i, o, u, æ, ø and å."
                                        from="Fewer"
                                        to="More"
                                        min={channel('vowels').min}
                                        max={channel('vowels').max}
                                        step={channel('vowels').step}
                                        value={channels.vowels}
                                        onChange={(v) => setChannel('vowels', v)}
                                    />
                                    <SelectField>
                                        <label htmlFor="ng-blend-source">Blend with another style</label>
                                        <select
                                            id="ng-blend-source"
                                            value={blendSource}
                                            onChange={(e) => setBlendSource(e.target.value)}
                                        >
                                            <option value="">None</option>
                                            {sourceKeys
                                                .filter((k) => k !== source)
                                                .map((k) => (
                                                    <option key={k} value={k}>
                                                        {sources[k].label}
                                                    </option>
                                                ))}
                                        </select>
                                    </SelectField>
                                    {secondary && (
                                        <Fader
                                            id="ng-blend"
                                            label="Mix"
                                            from={primary.label}
                                            to={secondary.label}
                                            min={0}
                                            max={100}
                                            step={1}
                                            value={blend}
                                            onChange={setBlend}
                                        />
                                    )}
                                </TunePanel>
                            )}
                        </Well>
                    </TuneArea>
                </Controls>
            </Layout>
        </Surface>
    )
}

/** The short key chip on a row ("N15"), opening the entry in the library. */
const KeyedChip = ({ entry }: { entry: KeyedEntry }) => (
    <KeyChip to={entry.to} aria-label={`${keyAccessibleName(entry)}, open in the library`}>
        <span>{keyCode(entry)}</span>
    </KeyChip>
)
