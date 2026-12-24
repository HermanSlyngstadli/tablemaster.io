// Name lists, generator settings and a quick generator, shared by the name
// generator page and the name picker other tools open.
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
import * as creatureCorpora from '../creatureSynthCorpora'
import { bigramSet, buildTables, generateBatch, normalizeName } from '../nameSynthEngine'

// ---------------------------------------------------------------------------
// Source lists
// ---------------------------------------------------------------------------

export type Source = { label: string; group: 'Fantasy' | 'Real-world inspired' | 'Creatures'; list: string[] }
export type CategoryKey = 'people' | 'places' | 'creatures'

export const PEOPLE: Record<string, Source> = {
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

// People, Places and Creatures list the same languages in the same order, so
// a style keeps its number key (1 is Elven everywhere) when the kind changes.
// Styles a kind has only for itself come after them.
export const PLACES: Record<string, Source> = {
    elven: { label: 'Elven', group: 'Fantasy', list: elvenPlace },
    dwarven: { label: 'Dwarven', group: 'Fantasy', list: dwarvenPlace },
    orcish: { label: 'Orcish', group: 'Fantasy', list: orcishPlace },
    gnomish: { label: 'Gnomish', group: 'Fantasy', list: gnomishPlace },
    nordic: { label: 'Nordic', group: 'Real-world inspired', list: nordicPlace },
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
    // Places only, after the shared languages
    monstrous: { label: 'Dark & monstrous', group: 'Fantasy', list: monsterPlace },
    norwegianNature: { label: 'Norwegian nature', group: 'Real-world inspired', list: dyrPlace },
}

/*
 * Creatures in every style: the style's folklore creatures (or, for the
 * fantasy races, invented ones), weighted three to one over the style's
 * people names. The creature list alone is too small to give a full batch at
 * full faithfulness; mixed half and half, the names sound like people.
 */
const CREATURE_WEIGHT = 3
const creatureList = (style: string, people: string[]) => {
    const creatures = (creatureCorpora as Record<string, string[]>)[`${style}Creature`] ?? []
    return [...Array<string[]>(CREATURE_WEIGHT).fill(creatures).flat(), ...people]
}

export const CREATURES: Record<string, Source> = {
    ...Object.fromEntries(
        Object.entries(PEOPLE).map(([style, { label, group, list }]) => [
            style,
            { label, group, list: creatureList(style, list) },
        ])
    ),
    // Creatures only, after the shared languages
    monsters: { label: 'Monsters', group: 'Creatures', list: monster },
    animals: { label: 'Animals (Norwegian)', group: 'Creatures', list: dyr },
}

export const CATEGORIES: Record<
    CategoryKey,
    { label: string; sources: Record<string, Source>; defaultSource: string }
> = {
    people: { label: 'People', sources: PEOPLE, defaultSource: 'elven' },
    places: { label: 'Places', sources: PLACES, defaultSource: 'nordic' },
    creatures: { label: 'Creatures', sources: CREATURES, defaultSource: 'monsters' },
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export type ChannelKey = 'order' | 'chaos' | 'rarity' | 'vowels' | 'harsh' | 'distinct' | 'minLen' | 'maxLen'

export type Channel = {
    key: ChannelKey
    label: string
    min: number
    max: number
    step: number
    defaultValue: number
    caption: string
}

export const CHANNELS: Channel[] = [
    {
        key: 'order',
        label: 'Faithfulness',
        min: 1,
        max: 3,
        step: 1,
        defaultValue: 2,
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
        defaultValue: 0.2,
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
        defaultValue: 0.3,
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
        defaultValue: 10,
        caption: 'Longest allowed name, in letters.',
    },
]

// Defaults: middle faithfulness with some originality and rarity. Measured
// over every style and kind, this fills a batch of 16 without falling back to
// a looser order (full faithfulness fell back for 18 of 61 styles) and keeps
// names further from any one source name. Originality above about 0.3 starts
// emptying the shortest lists, such as Chinese.
export const DEFAULT_CHANNELS = Object.fromEntries(CHANNELS.map((c) => [c.key, c.defaultValue])) as Record<
    ChannelKey,
    number
>

// Lengths are relative to the chosen style: place names run much longer than
// people's names, so fixed letter counts made "Short" places nearly
// impossible. Each preset is a percentile band of the source's own lengths.
export type LengthKey = 'short' | 'medium' | 'long'
export const LENGTHS: Record<LengthKey, { label: string; from: number; to: number }> = {
    short: { label: 'Short', from: 0.05, to: 0.4 },
    medium: { label: 'Medium', from: 0.2, to: 0.8 },
    long: { label: 'Long', from: 0.6, to: 0.98 },
}

export const MEDIUM_LONGEST = 10

export const lengthRange = (list: string[], preset: LengthKey) => {
    const lengths = list
        .map((n) => normalizeName(n).length)
        .filter(Boolean)
        .sort((a, b) => a - b)
    const at = (q: number) => lengths[Math.min(lengths.length - 1, Math.floor(q * lengths.length))]
    const minLen = Math.max(3, at(LENGTHS[preset].from))
    // Medium, the default, always runs to 10 letters: each style keeps its own
    // shortest, and names end where the style's names end, so short styles
    // (Chinese) stay short. Short and Long follow the style's own lengths.
    const maxLen = preset === 'medium' ? MEDIUM_LONGEST : at(LENGTHS[preset].to)
    return { minLen, maxLen: Math.max(minLen + 1, maxLen) }
}

/**
 * A batch of new names from one list with the default settings: what the
 * name picker shows. Same rules as the page: never a name from the list
 * itself, and faithfulness steps down if the list runs out of new names.
 */
export const quickNames = (list: string[], count: number, avoid: string[] = []): string[] => {
    const tables = buildTables(list)
    const sourceBigrams = list.map(normalizeName).filter(Boolean).map(bigramSet)
    const exclude = new Set([...list, ...avoid].map(normalizeName))
    const { minLen, maxLen } = lengthRange(list, 'medium')
    const names: string[] = []
    for (let order = DEFAULT_CHANNELS.order; order >= 1 && names.length < count; order--) {
        const batch = generateBatch(
            tables,
            {
                order,
                temperature: DEFAULT_CHANNELS.chaos,
                vowelFactor: DEFAULT_CHANNELS.vowels,
                harshFactor: DEFAULT_CHANNELS.harsh,
                rarity: DEFAULT_CHANNELS.rarity,
                distinct: DEFAULT_CHANNELS.distinct,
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
    return names
}
