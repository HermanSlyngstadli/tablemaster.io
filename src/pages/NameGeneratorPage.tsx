import { useCallback, useEffect, useMemo, useState } from 'react'
import styled from 'styled-components'
import { Button, Details, Field, Heading, Label, Paragraph, Select, ToggleGroup } from '@digdir/designsystemet-react'
import { RefreshIcon } from '../components/icons/RefreshIcon'
import { MainContent } from '../components/MainContent'
import { PageContainer } from '../components/PageContainer'
import { SideNavigation } from '../components/SideNavigation'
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
import {
    bigramSet,
    buildTables,
    capitalizeName,
    generateBatch,
    mergeTables,
    normalizeName,
} from '../nameSynthEngine'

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

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const Header = styled.header`
    padding: 16px 16px 16px;
    border-bottom: 1px solid var(--ds-color-border-subtle);

    @media (max-width: 768px) {
        padding: 8px 12px 12px;
    }
`

const Subtitle = styled(Paragraph)`
    margin-top: 4px;
    color: var(--ds-color-neutral-text-subtle);
`

const GeneratorSection = styled.section`
    display: flex;
    flex-grow: 1;
    min-width: 0;
    min-height: 0;

    @media (max-width: 768px) {
        flex-direction: column;
    }
`

const SettingsPanel = styled.div`
    flex-basis: 320px;
    flex-shrink: 0;
    overflow-y: auto;
    padding: 20px 16px;
    display: flex;
    flex-direction: column;
    gap: 20px;
    border-right: 1px solid var(--ds-color-border-subtle);

    @media (max-width: 768px) {
        flex-basis: auto;
        padding: 16px 12px;
        border-right: none;
        border-bottom: 1px solid var(--ds-color-border-subtle);
    }
`

const Group = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
`

const GroupLabel = styled.span`
    font-weight: 500;
`

const Examples = styled(Paragraph)`
    color: var(--ds-color-neutral-text-subtle);
    font-style: italic;
`

const AdvancedContent = styled.div`
    display: flex;
    flex-direction: column;
    gap: 16px;
`

const SliderHeader = styled.div`
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
`

const SliderValue = styled.span`
    font-variant-numeric: tabular-nums;
    color: var(--ds-color-neutral-text-subtle);
`

const RangeInput = styled.input`
    width: 100%;
    margin: 6px 0 0;
    accent-color: var(--ds-color-accent-base-default);
`

const Caption = styled(Paragraph)`
    margin-top: 2px;
    color: var(--ds-color-neutral-text-subtle);
`

const ResultsPanel = styled.div`
    flex-grow: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 20px 24px;
    display: flex;
    flex-direction: column;
    gap: 24px;

    @media (max-width: 768px) {
        padding: 16px 12px;
    }
`

const ResultsHeader = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
`

const HeaderActions = styled.div`
    display: flex;
    gap: 4px;
`

const NameGrid = styled.ul`
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
    gap: 8px;
`

const NameCard = styled.li<{ $saved?: boolean }>`
    display: flex;
    align-items: stretch;
    border-radius: var(--ds-border-radius-md, 8px);
    border: 1px solid
        ${(p) => (p.$saved ? 'var(--ds-color-accent-border-default)' : 'var(--ds-color-neutral-border-subtle)')};
    background: var(--ds-color-neutral-surface-default);
    overflow: hidden;

    &:hover {
        border-color: var(--ds-color-neutral-border-default);
    }
`

const cardButton = `
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;

    &:hover {
        background: var(--ds-color-neutral-surface-hover);
    }

    &:focus-visible {
        outline: 2px solid var(--ds-color-focus-outer);
        outline-offset: -2px;
    }
`

const CopyButton = styled.button`
    ${cardButton}
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    text-align: left;
    font-size: 1.1rem;
`

const CopyHint = styled.span<{ $copied: boolean }>`
    font-size: 0.75rem;
    color: ${(p) => (p.$copied ? 'var(--ds-color-success-text-default)' : 'var(--ds-color-neutral-text-subtle)')};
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
    width: 40px;
    flex-shrink: 0;
    border-left: 1px solid var(--ds-color-neutral-border-subtle);
    color: ${(p) => (p.$active ? 'var(--ds-color-accent-text-default)' : 'var(--ds-color-neutral-text-subtle)')};
`

const Notice = styled(Paragraph)`
    color: var(--ds-color-neutral-text-subtle);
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

const loadSaved = (): string[] => {
    try {
        const parsed = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]')
        return Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'string') : []
    } catch {
        return []
    }
}

const copyText = (text: string) => navigator.clipboard?.writeText(text).catch(() => undefined)

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export const NameGeneratorPage = () => {
    const [category, setCategory] = useState<CategoryKey>('people')
    const [source, setSource] = useState(CATEGORIES.people.defaultSource)
    const [blendSource, setBlendSource] = useState(NO_BLEND)
    const [blend, setBlend] = useState(50)
    const [channels, setChannels] = useState(DEFAULT_CHANNELS)
    const [lengthPreset, setLengthPreset] = useState<LengthKey | 'custom'>('medium')
    const [count, setCount] = useState(16)
    const [results, setResults] = useState<string[] | null>(null)
    const [saved, setSaved] = useState<string[]>(loadSaved)
    const [copied, setCopied] = useState<string | null>(null)
    const [status, setStatus] = useState('')

    const sources = CATEGORIES[category].sources
    const primary = sources[source] ?? sources[CATEGORIES[category].defaultSource]
    const secondary = blendSource ? sources[blendSource] : undefined

    useEffect(() => {
        localStorage.setItem(SAVED_KEY, JSON.stringify(saved))
    }, [saved])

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

    const toggleSaved = (name: string) =>
        setSaved((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]))

    const renderCard = (name: string) => {
        const isSaved = saved.includes(name)
        return (
            <NameCard key={name} $saved={isSaved}>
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
                    title={isSaved ? 'Remove from saved' : 'Save'}
                    onClick={() => toggleSaved(name)}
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

    return (
        <PageContainer>
            <SideNavigation />
            <MainContent>
                <Header>
                    <Heading level={1} data-size="md">
                        Name generator
                    </Heading>
                    <Subtitle data-size="sm">
                        Invent names for characters, places and creatures. Click a name to copy it, or star it to keep
                        it.
                    </Subtitle>
                </Header>
                <GeneratorSection>
                    <SettingsPanel>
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
                            <Examples data-size="xs">e.g. {examples}</Examples>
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
                                            <Caption id={`ctl-${c.key}-caption`} data-size="xs">
                                                {c.caption}
                                            </Caption>
                                        </div>
                                    ))}
                                    <Button
                                        variant="tertiary"
                                        data-size="sm"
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
                    </SettingsPanel>

                    <ResultsPanel>
                        {/* One short announcement per batch or copy, instead of
                            reading out every name. */}
                        <span className="ds-sr-only" role="status">
                            {status}
                        </span>

                        {saved.length > 0 && (
                            <section aria-labelledby="saved-heading">
                                <ResultsHeader>
                                    <Heading level={2} data-size="xs" id="saved-heading">
                                        Saved ({saved.length})
                                    </Heading>
                                    <HeaderActions>
                                        <Button
                                            variant="tertiary"
                                            data-size="sm"
                                            onClick={() => {
                                                copyText(saved.join('\n'))
                                                setStatus('Copied all saved names')
                                            }}
                                        >
                                            Copy all
                                        </Button>
                                        <Button variant="tertiary" data-size="sm" onClick={() => setSaved([])}>
                                            Clear
                                        </Button>
                                    </HeaderActions>
                                </ResultsHeader>
                                <NameGrid>{saved.map(renderCard)}</NameGrid>
                            </section>
                        )}

                        <section aria-labelledby="results-heading">
                            <ResultsHeader>
                                <Heading level={2} data-size="xs" id="results-heading">
                                    {CATEGORIES[category].label} · {primary.label}
                                    {secondary ? ` + ${secondary.label}` : ''}
                                </Heading>
                                {results && results.length > 0 && (
                                    <Button
                                        variant="tertiary"
                                        data-size="sm"
                                        onClick={() => {
                                            copyText(results.join('\n'))
                                            setStatus('Copied all names')
                                        }}
                                    >
                                        Copy all
                                    </Button>
                                )}
                            </ResultsHeader>
                            {results && results.length > 0 && (
                                <NameGrid>{results.map(renderCard)}</NameGrid>
                            )}
                            {shortfall && (
                                <Notice data-size="sm">
                                    {results.length === 0
                                        ? 'No names fit these settings.'
                                        : `Only ${results.length} names fit these settings.`}{' '}
                                    Try another length, or lower Faithfulness, Originality or Rarity under Advanced.
                                </Notice>
                            )}
                        </section>
                    </ResultsPanel>
                </GeneratorSection>
            </MainContent>
        </PageContainer>
    )
}
