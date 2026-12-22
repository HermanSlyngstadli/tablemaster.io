import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import styled from 'styled-components'
import { Details, Field, Label, Select, ToggleGroup } from '@digdir/designsystemet-react'
import { RefreshIcon } from '../components/icons/RefreshIcon'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel, PanelHeader } from '../components/Panel'
import { PageHeader, ToolColumns, WorkArea } from '../components/WorkArea'
import { KeyedLink } from '../components/keys/KeyedLink'
import { keyAccessibleName, keyCode } from '../components/keys/keys'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { LibraryRow, toKeyedEntry } from '../services/library'
import { dyr, monster } from '../Names'
import {
    african,
    american,
    angloSaxon,
    arabian,
    chinese,
    dwarven,
    easternEuropean,
    elven,
    germanic,
    gnomish,
    japanese,
    latin,
    latina,
    malay,
    mediterranean,
    nordic,
    norse,
    orcish,
    pacific,
} from '../nameSynthCorpora'
import {
    africanPlace,
    americanPlace,
    angloSaxonPlace,
    arabianPlace,
    chinesePlace,
    dwarvenPlace,
    dyrPlace,
    easternEuropeanPlace,
    elvenPlace,
    germanicPlace,
    gnomishPlace,
    japanesePlace,
    latinaPlace,
    latinPlace,
    malayPlace,
    mediterraneanPlace,
    monsterPlace,
    nordicPlace,
    norsePlace,
    orcishPlace,
    pacificPlace,
} from '../placeSynthCorpora'
import { bigramSet, buildTables, capitalizeName, generateBatch, mergeTables, normalizeName } from '../nameSynthEngine'

// ---------------------------------------------------------------------------
// Source lists
// ---------------------------------------------------------------------------

type Source = { label: string; group: 'Fantasy' | 'Real-world inspired' | 'Creatures'; list: string[] }
type CategoryKey = 'people' | 'places' | 'creatures'

const PEOPLE: Record<string, Source> = {
    elven: { label: 'Elven', group: 'Fantasy', list: elven },
    dwarven: { label: 'Dwarven', group: 'Fantasy', list: dwarven },
    orcish: { label: 'Orcish', group: 'Fantasy', list: orcish },
    gnomish: { label: 'Gnomish', group: 'Fantasy', list: gnomish },
    nordic: { label: 'Nordic', group: 'Real-world inspired', list: nordic },
    norse: { label: 'Norse', group: 'Real-world inspired', list: norse },
    angloSaxon: { label: 'Anglo-Saxon', group: 'Real-world inspired', list: angloSaxon },
    germanic: { label: 'Germanic', group: 'Real-world inspired', list: germanic },
    easternEuropean: { label: 'Eastern European', group: 'Real-world inspired', list: easternEuropean },
    latin: { label: 'Latin', group: 'Real-world inspired', list: latin },
    latina: { label: 'Latina', group: 'Real-world inspired', list: latina },
    mediterranean: { label: 'Mediterranean', group: 'Real-world inspired', list: mediterranean },
    arabian: { label: 'Arabian', group: 'Real-world inspired', list: arabian },
    african: { label: 'African', group: 'Real-world inspired', list: african },
    pacific: { label: 'Pacific', group: 'Real-world inspired', list: pacific },
    chinese: { label: 'Chinese', group: 'Real-world inspired', list: chinese },
    japanese: { label: 'Japanese', group: 'Real-world inspired', list: japanese },
    malay: { label: 'Malay', group: 'Real-world inspired', list: malay },
    american: { label: 'American', group: 'Real-world inspired', list: american },
}

const PLACES: Record<string, Source> = {
    elven: { label: 'Elven', group: 'Fantasy', list: elvenPlace },
    dwarven: { label: 'Dwarven', group: 'Fantasy', list: dwarvenPlace },
    orcish: { label: 'Orcish', group: 'Fantasy', list: orcishPlace },
    gnomish: { label: 'Gnomish', group: 'Fantasy', list: gnomishPlace },
    monstrous: { label: 'Dark & monstrous', group: 'Fantasy', list: monsterPlace },
    nordic: { label: 'Nordic', group: 'Real-world inspired', list: nordicPlace },
    norwegianNature: { label: 'Norwegian nature', group: 'Real-world inspired', list: dyrPlace },
    norse: { label: 'Norse', group: 'Real-world inspired', list: norsePlace },
    angloSaxon: { label: 'Anglo-Saxon', group: 'Real-world inspired', list: angloSaxonPlace },
    germanic: { label: 'Germanic', group: 'Real-world inspired', list: germanicPlace },
    easternEuropean: { label: 'Eastern European', group: 'Real-world inspired', list: easternEuropeanPlace },
    latin: { label: 'Latin', group: 'Real-world inspired', list: latinPlace },
    latina: { label: 'Latina', group: 'Real-world inspired', list: latinaPlace },
    mediterranean: { label: 'Mediterranean', group: 'Real-world inspired', list: mediterraneanPlace },
    arabian: { label: 'Arabian', group: 'Real-world inspired', list: arabianPlace },
    african: { label: 'African', group: 'Real-world inspired', list: africanPlace },
    pacific: { label: 'Pacific', group: 'Real-world inspired', list: pacificPlace },
    chinese: { label: 'Chinese', group: 'Real-world inspired', list: chinesePlace },
    japanese: { label: 'Japanese', group: 'Real-world inspired', list: japanesePlace },
    malay: { label: 'Malay', group: 'Real-world inspired', list: malayPlace },
    american: { label: 'American', group: 'Real-world inspired', list: americanPlace },
}

const CREATURES: Record<string, Source> = {
    monsters: { label: 'Monsters', group: 'Creatures', list: monster },
    animals: { label: 'Animals (Norwegian)', group: 'Creatures', list: dyr },
}

const CATEGORIES: Record<CategoryKey, { label: string; sources: Record<string, Source>; defaultSource: string }> = {
    people: { label: 'People', sources: PEOPLE, defaultSource: 'elven' },
    places: { label: 'Places', sources: PLACES, defaultSource: 'nordic' },
    creatures: { label: 'Creatures', sources: CREATURES, defaultSource: 'monsters' },
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

type ChannelKey = 'order' | 'chaos' | 'rarity' | 'vowels' | 'harsh' | 'distinct' | 'minLen' | 'maxLen'

type Channel = {
    key: ChannelKey
    label: string
    min: number
    max: number
    step: number
    defaultValue: number
    caption: string
}

const CHANNELS: Channel[] = [
    {
        key: 'order',
        label: 'Faithfulness',
        min: 1,
        max: 3,
        step: 1,
        defaultValue: 3,
        caption: 'How closely names follow the source. Lowered automatically if a style runs out of new names.',
    },
    {
        key: 'chaos',
        label: 'Chaos',
        min: 0.3,
        max: 2,
        step: 0.05,
        defaultValue: 1,
        caption: 'Low = safe, familiar letters. High = more surprising picks.',
    },
    {
        key: 'rarity',
        label: 'Rarity',
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 0,
        caption: 'Favours unusual letter combinations over common ones.',
    },
    {
        key: 'vowels',
        label: 'Vowels',
        min: 0,
        max: 2,
        step: 0.05,
        defaultValue: 1,
        caption: 'More or fewer vowels (a e i o u y æ ø å).',
    },
    {
        key: 'harsh',
        label: 'Harshness',
        min: 0,
        max: 2,
        step: 0.05,
        defaultValue: 1,
        caption: 'More or fewer hard consonants (k g t d x z q p b).',
    },
    {
        key: 'distinct',
        label: 'Originality',
        min: 0,
        max: 0.9,
        step: 0.05,
        defaultValue: 0,
        caption: 'Rejects names that sound too much like one specific source name.',
    },
    {
        key: 'minLen',
        label: 'Min length',
        min: 2,
        max: 12,
        step: 1,
        defaultValue: 4,
        caption: 'Shortest allowed name, in letters.',
    },
    {
        key: 'maxLen',
        label: 'Max length',
        min: 3,
        max: 14,
        step: 1,
        defaultValue: 8,
        caption: 'Longest allowed name, in letters.',
    },
]

const DEFAULT_CHANNELS = Object.fromEntries(CHANNELS.map((c) => [c.key, c.defaultValue])) as Record<ChannelKey, number>

// Lengths are relative to the chosen style: place names run much longer than
// people's names, so fixed letter counts made "Short" places nearly
// impossible. Each preset is a percentile band of the source's own lengths.
type LengthKey = 'short' | 'medium' | 'long'
const LENGTHS: Record<LengthKey, { label: string; from: number; to: number }> = {
    short: { label: 'Short', from: 0.05, to: 0.4 },
    medium: { label: 'Medium', from: 0.2, to: 0.8 },
    long: { label: 'Long', from: 0.6, to: 0.98 },
}

const lengthRange = (list: string[], preset: LengthKey) => {
    const lengths = list
        .map((n) => normalizeName(n).length)
        .filter(Boolean)
        .sort((a, b) => a - b)
    const at = (q: number) => lengths[Math.min(lengths.length - 1, Math.floor(q * lengths.length))]
    const minLen = Math.max(3, at(LENGTHS[preset].from))
    return { minLen, maxLen: Math.max(minLen + 1, at(LENGTHS[preset].to)) }
}

const COUNTS = [8, 16, 24]
const NO_BLEND = ''
const SAVED_KEY = 'saved-names'

// People and creatures are NPCs; places are locations.
const LIBRARY_CATEGORY: Record<CategoryKey, 'N' | 'L'> = { people: 'N', places: 'L', creatures: 'N' }

/** What the name generator stores in a library entry's data. */
type NameEntryData = { tool: 'names'; kind: CategoryKey; style: string | null }

const isFromNames = (row: LibraryRow) => (row.data as { tool?: string } | null)?.tool === 'names'

/*
 * Signed out, starred names stay in this browser. Older versions kept only
 * the name, so a name may have no category.
 */
type LocalName = { name: string; category: CategoryKey | null }

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const Settings = styled(Panel)`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
`

const Results = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
    min-width: 0;
`

const Group = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
`

const GroupLabel = styled.span`
    font: var(--tm-type-ui);
`

const Muted = styled.p`
    margin: 0;
    color: var(--tm-ink-muted);
    font-size: 15px;
    line-height: 1.4;
`

const AdvancedContent = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
`

const SliderHeader = styled.div`
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--tm-space-sm);
`

const SliderValue = styled.span`
    font-variant-numeric: var(--tm-numerals);
    color: var(--tm-ink-muted);
`

const RangeInput = styled.input`
    width: 100%;
    margin: 6px 0 0;
    accent-color: var(--tm-action);
`

const HeaderActions = styled.div`
    display: flex;
    gap: var(--tm-space-xs);
`

const NameGrid = styled.ul`
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: var(--tm-space-sm);
`

const NameCard = styled.li`
    display: flex;
    align-items: stretch;
    min-height: 44px;
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-control);
    background: var(--tm-surface);
    overflow: hidden;

    &:hover {
        border-color: var(--tm-hairline-strong);
    }
`

const cardButton = `
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;

    &:hover {
        background: var(--tm-ground);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: -2px;
    }

    &:disabled {
        cursor: default;
        opacity: 0.6;
    }
`

const CopyButton = styled.button`
    ${cardButton}
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--tm-space-sm);
    padding: 8px 12px;
    text-align: left;
    font: var(--tm-type-body);
    font-size: 18px;

    > span:first-child {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
`

const CopyHint = styled.span<{ $copied: boolean }>`
    font: var(--tm-type-ui);
    font-size: 13px;
    color: var(--tm-ink-muted);
    opacity: ${(p) => (p.$copied ? 1 : 0)};
    transition: opacity 120ms;

    ${CopyButton}:hover &,
    ${CopyButton}:focus-visible & {
        opacity: 1;
    }
`

const StarButton = styled.button<{ $active: boolean }>`
    ${cardButton}
    display: grid;
    place-items: center;
    width: 44px;
    flex-shrink: 0;
    border-left: 1px solid var(--tm-hairline);
    color: ${(p) => (p.$active ? 'var(--tm-ink)' : 'var(--tm-ink-muted)')};
`

// A saved name's key, in place of its star: blue, because it is a key.
const KeyStub = styled(Link)`
    display: grid;
    place-items: center;
    flex-shrink: 0;
    padding: 0 10px;
    border-left: 1px solid var(--tm-key-line);
    background: var(--tm-key-wash);
    color: var(--tm-key);
    font: var(--tm-type-key);
    font-size: 15px;
    font-variant-numeric: var(--tm-numerals);
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: -2px;
    }
`

const SavedKeys = styled.ul`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-sm);
    margin: 0;
    padding: 0;
    list-style: none;
`

const ImportBox = styled(Panel)`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-md);
`

const ImportActions = styled.div`
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--tm-space-sm);
`

const StarIcon = ({ filled }: { filled: boolean }) => (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
        <path
            d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"
            fill={filled ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
        />
    </svg>
)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const groupSources = (sources: Record<string, Source>) => {
    const groups = new Map<string, [string, Source][]>()
    for (const entry of Object.entries(sources)) {
        const list = groups.get(entry[1].group) ?? []
        list.push(entry)
        groups.set(entry[1].group, list)
    }
    return [...groups.entries()]
}

const SourceSelect = ({
    id,
    value,
    onChange,
    sources,
    allowNone,
}: {
    id: string
    value: string
    onChange: (value: string) => void
    sources: Record<string, Source>
    allowNone?: boolean
}) => {
    const groups = groupSources(sources)
    const renderOptions = (entries: [string, Source][]) =>
        entries.map(([key, { label }]) => (
            <Select.Option key={key} value={key}>
                {label}
            </Select.Option>
        ))

    return (
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
            {allowNone && <Select.Option value={NO_BLEND}>None</Select.Option>}
            {groups.length === 1
                ? renderOptions(groups[0][1])
                : groups.map(([group, entries]) => (
                      <Select.Optgroup key={group} label={group}>
                          {renderOptions(entries)}
                      </Select.Optgroup>
                  ))}
        </Select>
    )
}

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

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export const NameGeneratorPage = () => {
    const { user, loading: authLoading } = useAuth()
    const { campaign } = useCampaign()
    const library = useLibrary()
    const signedIn = !!user

    const [category, setCategory] = useState<CategoryKey>('people')
    const [source, setSource] = useState(CATEGORIES.people.defaultSource)
    const [blendSource, setBlendSource] = useState(NO_BLEND)
    const [blend, setBlend] = useState(50)
    const [channels, setChannels] = useState(DEFAULT_CHANNELS)
    const [lengthPreset, setLengthPreset] = useState<LengthKey | 'custom'>('medium')
    const [count, setCount] = useState(16)
    const [results, setResults] = useState<string[] | null>(null)
    const [localSaved, setLocalSaved] = useState<LocalName[]>(loadSaved)
    const [copied, setCopied] = useState<string | null>(null)
    const [status, setStatus] = useState('')
    const [saving, setSaving] = useState<Set<string>>(new Set())
    const [error, setError] = useState<string | null>(null)
    const [importHidden, setImportHidden] = useState(false)
    const [importAs, setImportAs] = useState<'people' | 'places'>('people')
    const [importing, setImporting] = useState(false)

    const sources = CATEGORIES[category].sources
    const primary = sources[source] ?? sources[CATEGORIES[category].defaultSource]
    const secondary = blendSource ? sources[blendSource] : undefined

    useEffect(() => {
        localStorage.setItem(SAVED_KEY, JSON.stringify(localSaved))
    }, [localSaved])

    const tablesA = useMemo(() => buildTables(primary.list), [primary])
    const tablesB = useMemo(() => (secondary ? buildTables(secondary.list) : null), [secondary])
    const tables = useMemo(
        () => (tablesB ? mergeTables(tablesA, tablesB, blend / 100) : tablesA),
        [tablesA, tablesB, blend]
    )
    // Never hand back a name that's already in the source lists — with small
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
        for (let order = Math.round(channels.order); order >= 1 && names.length < count; order--) {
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
                count - names.length,
                sourceBigrams
            )
            names.push(...batch.names)
        }
        setResults(names)
        setCopied(null)
        setStatus(`${names.length} new names`)
    }, [tables, channels, minLen, maxLen, count, sourceBigrams, exclude])

    // Live results: every settings change produces a fresh batch, including
    // the first render, so the page never starts empty.
    useEffect(() => {
        generate()
    }, [generate])

    const changeCategory = (value: string) => {
        const next = value as CategoryKey
        setCategory(next)
        setSource(CATEGORIES[next].defaultSource)
        setBlendSource(NO_BLEND)
    }

    const setChannel = (key: ChannelKey, value: number) => {
        const isLength = key === 'minLen' || key === 'maxLen'
        // Touching a length slider switches to a custom range, starting from
        // whatever the preset currently resolves to.
        if (isLength) setLengthPreset('custom')
        setChannels((prev) => {
            const next = isLength ? { ...prev, minLen, maxLen, [key]: value } : { ...prev, [key]: value }
            if (key === 'minLen' && value > next.maxLen) next.maxLen = value
            if (key === 'maxLen' && value < next.minLen) next.minLen = value
            return next
        })
    }

    const copy = (name: string) => {
        copyText(name)
        setCopied(name)
        setStatus(`Copied ${name}`)
        setTimeout(() => setCopied((c) => (c === name ? null : c)), 1200)
    }

    // --- Saving --------------------------------------------------------------

    // Names this tool saved to the current campaign, in the order they were saved.
    const librarySaved = useMemo(
        () => library.entries.filter(isFromNames).sort((a, b) => a.created_at.localeCompare(b.created_at)),
        [library.entries]
    )

    // Any entry of the right category with this name counts as saved, so the
    // same name isn't saved twice even if it was added some other way.
    const libraryEntryFor = (name: string) =>
        library.entries.find((e) => e.category === LIBRARY_CATEGORY[category] && sameName(e.name, name))

    // style is null for names imported from this browser, whose style wasn't kept.
    const saveToLibrary = async (name: string, kind: CategoryKey, style: string | null) => {
        const data: NameEntryData = { tool: 'names', kind, style }
        const tags = [style ? CATEGORIES[kind].sources[style]?.label : null, kind === 'creatures' ? 'Creature' : null]
        return library.add({
            category: LIBRARY_CATEGORY[kind],
            name,
            tags: tags.filter((t): t is string => !!t),
            data,
        })
    }

    const save = async (name: string) => {
        setSaving((s) => new Set(s).add(name))
        setError(null)
        try {
            const row = await saveToLibrary(name, category, source)
            setStatus(`Saved as ${keyAccessibleName(toKeyedEntry(row))}`)
        } catch (err) {
            setError(`Couldn't save ${name}: ${(err as Error).message}`)
        } finally {
            setSaving((s) => {
                const next = new Set(s)
                next.delete(name)
                return next
            })
        }
    }

    const toggleLocal = (name: string) =>
        setLocalSaved((prev) =>
            prev.some((n) => n.name === name) ? prev.filter((n) => n.name !== name) : [...prev, { name, category }]
        )

    // --- Importing names saved in this browser --------------------------------

    const showImport = signedIn && !authLoading && !library.loading && localSaved.length > 0 && !importHidden
    const unmarked = localSaved.filter((n) => n.category === null).length

    const importLocal = async () => {
        setImporting(true)
        setError(null)
        const left: LocalName[] = []
        let added = 0
        // One at a time, so keys come out in the order the names were starred.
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
        if (left.length > 0) setError(`${left.length} names couldn't be added. They're still saved in this browser.`)
        setStatus(`Added ${added} names to the library`)
    }

    // --- Rendering -------------------------------------------------------------

    const renderCard = (name: string) => {
        if (signedIn) {
            const row = libraryEntryFor(name)
            const entry = row && toKeyedEntry(row)
            return (
                <NameCard key={name}>
                    <CopyButton type="button" onClick={() => copy(name)}>
                        <span>{name}</span>
                        <CopyHint $copied={copied === name} aria-hidden>
                            {copied === name ? 'Copied' : 'Copy'}
                        </CopyHint>
                    </CopyButton>
                    {entry ? (
                        <KeyStub
                            to={entry.to}
                            aria-label={`${keyAccessibleName(entry)}, open in the library`}
                            title="Open in the library"
                        >
                            {keyCode(entry)}
                        </KeyStub>
                    ) : (
                        <StarButton
                            type="button"
                            $active={false}
                            disabled={saving.has(name)}
                            aria-label={`Save ${name} to the library`}
                            title="Save to the library"
                            onClick={() => save(name)}
                        >
                            <StarIcon filled={saving.has(name)} />
                        </StarButton>
                    )}
                </NameCard>
            )
        }

        const isSaved = localSaved.some((n) => n.name === name)
        return (
            <NameCard key={name}>
                <CopyButton type="button" onClick={() => copy(name)}>
                    <span>{name}</span>
                    <CopyHint $copied={copied === name} aria-hidden>
                        {copied === name ? 'Copied' : 'Copy'}
                    </CopyHint>
                </CopyButton>
                <StarButton
                    type="button"
                    $active={isSaved}
                    aria-pressed={isSaved}
                    aria-label={isSaved ? `Remove ${name} from saved` : `Save ${name}`}
                    title={isSaved ? 'Remove from saved' : 'Save in this browser'}
                    onClick={() => toggleLocal(name)}
                >
                    <StarIcon filled={isSaved} />
                </StarButton>
            </NameCard>
        )
    }

    const examples = primary.list
        .slice(0, 3)
        .map((n) => capitalizeName(n))
        .join(', ')
    const shortfall = results && results.length < count
    const categoryWord = LIBRARY_CATEGORY[category] === 'L' ? 'location' : 'NPC'

    return (
        <WorkArea>
            <PageHeader
                title="Name generator"
                description={
                    signedIn
                        ? `Invent names for characters, places and creatures. Click a name to copy it, or star it to save it as ${
                              categoryWord === 'NPC' ? 'an' : 'a'
                          } ${categoryWord} in your library.`
                        : 'Invent names for characters, places and creatures. Click a name to copy it, or star it to keep it.'
                }
            />

            {/* One short announcement per batch, copy or save, instead of
                reading out every name. */}
            <span className="ds-sr-only" role="status">
                {status}
            </span>

            {showImport && (
                <ImportBox aria-labelledby="import-heading">
                    <PanelHeader title="Names saved in this browser" id="import-heading" />
                    <Muted>
                        {localSaved.length === 1 ? 'One name is' : `${localSaved.length} names are`} saved only in this
                        browser: {localSaved.map((n) => n.name).join(', ')}. Add{' '}
                        {localSaved.length === 1 ? 'it' : 'them'} to {campaign?.name ?? 'your campaign'} so{' '}
                        {localSaved.length === 1 ? 'it gets a key' : 'each gets a key'} and{' '}
                        {localSaved.length === 1 ? 'is' : 'are'} kept with your account.
                    </Muted>
                    <ImportActions>
                        {unmarked > 0 && (
                            <Field>
                                <Label htmlFor="import-as">
                                    {unmarked === localSaved.length ? 'Save them as' : `Save ${unmarked} unsorted as`}
                                </Label>
                                <Select
                                    id="import-as"
                                    value={importAs}
                                    onChange={(e) => setImportAs(e.target.value as 'people' | 'places')}
                                >
                                    <Select.Option value="people">NPCs</Select.Option>
                                    <Select.Option value="places">Locations</Select.Option>
                                </Select>
                            </Field>
                        )}
                        <Button onClick={importLocal} disabled={importing}>
                            {importing ? 'Adding…' : 'Add to library'}
                        </Button>
                        <Button variant="ghost" onClick={() => setImportHidden(true)} disabled={importing}>
                            Not now
                        </Button>
                    </ImportActions>
                </ImportBox>
            )}

            {error && <Notice tone="error">{error}</Notice>}

            <ToolColumns>
                <Settings aria-label="Settings">
                    <Group role="group" aria-labelledby="category-label">
                        <GroupLabel id="category-label">Category</GroupLabel>
                        <ToggleGroup value={category} onChange={changeCategory} name="category" data-size="sm">
                            {(Object.keys(CATEGORIES) as CategoryKey[]).map((key) => (
                                <ToggleGroup.Item key={key} value={key}>
                                    {CATEGORIES[key].label}
                                </ToggleGroup.Item>
                            ))}
                        </ToggleGroup>
                    </Group>

                    <Field>
                        <Label htmlFor="style">Style</Label>
                        <SourceSelect id="style" value={source} onChange={setSource} sources={sources} />
                        <Muted>e.g. {examples}</Muted>
                    </Field>

                    <Group role="group" aria-labelledby="length-label">
                        <GroupLabel id="length-label">Length</GroupLabel>
                        <ToggleGroup
                            value={lengthPreset === 'custom' ? '' : lengthPreset}
                            onChange={(v) => setLengthPreset(v as LengthKey)}
                            name="length"
                            data-size="sm"
                        >
                            {(Object.keys(LENGTHS) as LengthKey[]).map((key) => (
                                <ToggleGroup.Item key={key} value={key}>
                                    {LENGTHS[key].label}
                                </ToggleGroup.Item>
                            ))}
                        </ToggleGroup>
                    </Group>

                    <Group role="group" aria-labelledby="count-label">
                        <GroupLabel id="count-label">How many</GroupLabel>
                        <ToggleGroup
                            value={String(count)}
                            onChange={(v) => setCount(Number(v))}
                            name="count"
                            data-size="sm"
                        >
                            {COUNTS.map((n) => (
                                <ToggleGroup.Item key={n} value={String(n)}>
                                    {n}
                                </ToggleGroup.Item>
                            ))}
                        </ToggleGroup>
                    </Group>

                    <Details data-size="sm">
                        <Details.Summary>Advanced</Details.Summary>
                        <Details.Content>
                            <AdvancedContent>
                                <Field>
                                    <Label htmlFor="blend-source">Blend with</Label>
                                    <SourceSelect
                                        id="blend-source"
                                        value={blendSource}
                                        onChange={setBlendSource}
                                        sources={sources}
                                        allowNone
                                    />
                                </Field>
                                {secondary && (
                                    <div>
                                        <SliderHeader>
                                            <Label htmlFor="blend">Mix</Label>
                                            <SliderValue>
                                                {100 - blend}% {primary.label} · {blend}% {secondary.label}
                                            </SliderValue>
                                        </SliderHeader>
                                        <RangeInput
                                            id="blend"
                                            type="range"
                                            min={0}
                                            max={100}
                                            value={blend}
                                            aria-valuetext={`${blend}% ${secondary.label}`}
                                            onChange={(e) => setBlend(Number(e.target.value))}
                                        />
                                    </div>
                                )}
                                {CHANNELS.map((c) => (
                                    <div key={c.key}>
                                        <SliderHeader>
                                            <Label htmlFor={`ctl-${c.key}`}>{c.label}</Label>
                                            <SliderValue>
                                                {c.key === 'minLen'
                                                    ? minLen
                                                    : c.key === 'maxLen'
                                                    ? maxLen
                                                    : c.step < 1
                                                    ? channels[c.key].toFixed(2)
                                                    : channels[c.key]}
                                            </SliderValue>
                                        </SliderHeader>
                                        <RangeInput
                                            id={`ctl-${c.key}`}
                                            type="range"
                                            min={c.min}
                                            max={c.max}
                                            step={c.step}
                                            value={
                                                c.key === 'minLen'
                                                    ? minLen
                                                    : c.key === 'maxLen'
                                                    ? maxLen
                                                    : channels[c.key]
                                            }
                                            aria-describedby={`ctl-${c.key}-caption`}
                                            onChange={(e) => setChannel(c.key, Number(e.target.value))}
                                        />
                                        <Muted id={`ctl-${c.key}-caption`}>{c.caption}</Muted>
                                    </div>
                                ))}
                                <Button
                                    variant="ghost"
                                    onClick={() => {
                                        setChannels(DEFAULT_CHANNELS)
                                        setLengthPreset('medium')
                                        setBlendSource(NO_BLEND)
                                        setBlend(50)
                                    }}
                                >
                                    Reset advanced settings
                                </Button>
                            </AdvancedContent>
                        </Details.Content>
                    </Details>

                    <Button onClick={generate}>
                        <RefreshIcon size={18} color="currentColor" />
                        Generate new names
                    </Button>
                </Settings>

                <Results>
                    <Panel aria-labelledby="results-heading">
                        <PanelHeader
                            id="results-heading"
                            title={`${CATEGORIES[category].label} · ${primary.label}${
                                secondary ? ` + ${secondary.label}` : ''
                            }`}
                        >
                            {results && results.length > 0 && (
                                <Button
                                    variant="ghost"
                                    onClick={() => {
                                        copyText(results.join('\n'))
                                        setStatus('Copied all names')
                                    }}
                                >
                                    Copy all
                                </Button>
                            )}
                        </PanelHeader>
                        {results && results.length > 0 && <NameGrid>{results.map(renderCard)}</NameGrid>}
                        {shortfall && (
                            <Muted style={{ marginTop: 'var(--tm-space-md)' }}>
                                {results.length === 0
                                    ? 'No names fit these settings.'
                                    : `Only ${results.length} names fit these settings.`}{' '}
                                Try another length, or lower Faithfulness, Originality or Rarity under Advanced.
                            </Muted>
                        )}
                    </Panel>

                    {signedIn
                        ? librarySaved.length > 0 && (
                              <Panel aria-labelledby="saved-heading">
                                  <PanelHeader id="saved-heading" title={`Saved names (${librarySaved.length})`}>
                                      <Button
                                          variant="ghost"
                                          onClick={() => {
                                              copyText(librarySaved.map((e) => e.name).join('\n'))
                                              setStatus('Copied all saved names')
                                          }}
                                      >
                                          Copy all
                                      </Button>
                                  </PanelHeader>
                                  <SavedKeys aria-label="Saved names">
                                      {librarySaved.map((row) => (
                                          <li key={row.id}>
                                              <KeyedLink entry={toKeyedEntry(row)} />
                                          </li>
                                      ))}
                                  </SavedKeys>
                              </Panel>
                          )
                        : localSaved.length > 0 && (
                              <Panel aria-labelledby="saved-heading">
                                  <PanelHeader id="saved-heading" title={`Saved (${localSaved.length})`}>
                                      <HeaderActions>
                                          <Button
                                              variant="ghost"
                                              onClick={() => {
                                                  copyText(localSaved.map((n) => n.name).join('\n'))
                                                  setStatus('Copied all saved names')
                                              }}
                                          >
                                              Copy all
                                          </Button>
                                          <Button variant="ghost" onClick={() => setLocalSaved([])}>
                                              Clear
                                          </Button>
                                      </HeaderActions>
                                  </PanelHeader>
                                  <NameGrid>{localSaved.map((n) => renderCard(n.name))}</NameGrid>
                                  <Muted style={{ marginTop: 'var(--tm-space-md)' }}>
                                      Saved in this browser only. Sign in to keep names in your campaign library, each
                                      with its own key.
                                  </Muted>
                              </Panel>
                          )}
                </Results>
            </ToolColumns>
        </WorkArea>
    )
}
