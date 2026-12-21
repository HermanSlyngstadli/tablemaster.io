// What the soundscape is made of, as data. The engine (engine.ts) knows how to
// mix; this file decides *what* each slider means. Adding a new element (fire,
// crowd, wildlife...) should only need a new entry here plus its sound files.

export type ElementKey = 'rain' | 'wind' | 'thunder'
export type ContextKey = 'outside' | 'roof' | 'inside' | 'cave'

// Piecewise-linear volume curve over the slider: [position 0–1, gain 0–1].
export type Curve = [number, number][]

export type LoopLayer = {
    file: string
    curve: Curve
    // Per-location multiplier. Missing = 1. Lets e.g. "rain on tent" exist
    // only under a roof, or the open-air rain thin out indoors.
    where?: Partial<Record<ContextKey, number>>
    // Sounds of the place you're in (rain on *your* tent/window, cave drips)
    // bypass the outdoor muffling — only far-away sounds get filtered.
    local?: boolean
}

export type Stage = { at: number; label: string }

export type LoopElement = {
    kind: 'loops'
    label: string
    stages: Stage[]
    layers: LoopLayer[]
    // Slow random swells in volume and brightness, scaled by intensity
    // (wind gusts). 0 = steady.
    gustiness?: number
}

export type EventElement = {
    kind: 'events'
    label: string
    stages: Stage[]
    file: string
}

export const ELEMENTS: Record<ElementKey, LoopElement | EventElement> = {
    rain: {
        kind: 'loops',
        label: 'Rain',
        stages: [
            { at: 0, label: 'Dry' },
            { at: 0.1, label: 'Drizzle' },
            { at: 0.35, label: 'Rain' },
            { at: 0.6, label: 'Showers' },
            { at: 0.85, label: 'Downpour' },
        ],
        layers: [
            {
                file: 'light-rain',
                curve: [
                    [0.04, 0],
                    [0.15, 0.55],
                    [0.35, 0.8],
                    [0.6, 0.35],
                    [0.85, 0.15],
                ],
            },
            {
                file: 'rain-on-leaves',
                curve: [
                    [0.25, 0],
                    [0.45, 0.75],
                    [0.7, 0.75],
                    [1, 0.45],
                ],
            },
            {
                file: 'heavy-rain',
                curve: [
                    [0.5, 0],
                    [0.72, 0.65],
                    [1, 1],
                ],
            },
            {
                file: 'rain-on-tent',
                local: true,
                where: { outside: 0, inside: 0, cave: 0 },
                curve: [
                    [0.04, 0],
                    [0.3, 0.55],
                    [1, 0.95],
                ],
            },
            {
                file: 'rain-on-window',
                local: true,
                where: { outside: 0, roof: 0, cave: 0 },
                curve: [
                    [0.04, 0],
                    [0.3, 0.45],
                    [1, 0.85],
                ],
            },
        ],
    },
    wind: {
        kind: 'loops',
        label: 'Wind',
        gustiness: 0.6,
        stages: [
            { at: 0, label: 'Still' },
            { at: 0.1, label: 'Breeze' },
            { at: 0.35, label: 'Windy' },
            { at: 0.6, label: 'Gale' },
            { at: 0.85, label: 'Howling' },
        ],
        layers: [
            {
                file: 'wind',
                curve: [
                    [0.04, 0],
                    [0.2, 0.5],
                    [0.5, 0.7],
                    [0.8, 0.4],
                ],
            },
            {
                file: 'wind-in-trees',
                where: { cave: 0.3 },
                curve: [
                    [0.25, 0],
                    [0.5, 0.65],
                    [0.8, 0.6],
                    [1, 0.4],
                ],
            },
            {
                file: 'howling-wind',
                curve: [
                    [0.55, 0],
                    [0.8, 0.6],
                    [1, 0.95],
                ],
            },
        ],
    },
    thunder: {
        kind: 'events',
        label: 'Thunder',
        file: 'thunder',
        stages: [
            { at: 0, label: 'None' },
            { at: 0.1, label: 'Distant' },
            { at: 0.35, label: 'Rolling' },
            { at: 0.6, label: 'Close' },
            { at: 0.85, label: 'Violent' },
        ],
    },
}

export type ContextDef = {
    label: string
    description: string
    // Low-pass on outdoor sounds (Hz): walls and rock swallow the highs.
    cutoff: number
    // How much of the outdoor weather reaches you.
    outdoorGain: number
    // Reverb sends: a small room or a large cave.
    room: number
    cave: number
    // Loops that belong to the place itself, regardless of weather.
    ambience?: { file: string; gain: number }[]
}

export const CONTEXTS: Record<ContextKey, ContextDef> = {
    outside: {
        label: 'Outside',
        description: 'In the open, nothing between you and the weather.',
        cutoff: 20000,
        outdoorGain: 1,
        room: 0,
        cave: 0,
    },
    roof: {
        label: 'Under a roof',
        description: 'A tent, porch or lean-to. Rain drums right above you.',
        cutoff: 7000,
        outdoorGain: 0.8,
        room: 0.04,
        cave: 0,
    },
    inside: {
        label: 'Inside',
        description: 'Behind walls. The storm is muffled; rain hits the window.',
        cutoff: 900,
        outdoorGain: 0.5,
        room: 0.18,
        cave: 0,
    },
    cave: {
        label: 'Cave',
        description: 'Deep rock. The weather is a distant roar, water drips and echoes.',
        cutoff: 450,
        outdoorGain: 0.4,
        room: 0,
        cave: 0.55,
        ambience: [{ file: 'droplets', gain: 0.55 }],
    },
}

export type SoundscapeSettings = Record<ElementKey, number> & { context: ContextKey }

// Presets are just combinations of the controls — no files of their own.
export const SCENES: { name: string; settings: SoundscapeSettings }[] = [
    { name: 'Clear skies', settings: { rain: 0, wind: 0.12, thunder: 0, context: 'outside' } },
    { name: 'Gentle drizzle', settings: { rain: 0.18, wind: 0.15, thunder: 0, context: 'outside' } },
    { name: 'Brewing storm', settings: { rain: 0, wind: 0.7, thunder: 0.3, context: 'outside' } },
    { name: 'Dry thunder', settings: { rain: 0, wind: 0.3, thunder: 0.55, context: 'outside' } },
    { name: 'Thunderstorm', settings: { rain: 0.75, wind: 0.6, thunder: 0.7, context: 'outside' } },
    { name: 'Camp under canvas', settings: { rain: 0.4, wind: 0.25, thunder: 0.1, context: 'roof' } },
    { name: 'Storm outside the inn', settings: { rain: 0.65, wind: 0.45, thunder: 0.45, context: 'inside' } },
    { name: 'Sheltering in a cave', settings: { rain: 0.85, wind: 0.7, thunder: 0.6, context: 'cave' } },
]

export const DEFAULT_SETTINGS: SoundscapeSettings = SCENES[1].settings

// One-shot effects the user fires by hand. Most recordings are long loops, so
// an effect plays a short faded slice of it, starting where a sound begins.
export type Effect = {
    key: string
    label: string
    group: 'Weather' | 'Creatures' | 'Magic'
    shortcut: string
} & (
    | {
          kind: 'thunder'
          closeness: number // 0 = far rumble, 1 = right overhead
      }
    | {
          kind: 'clip'
          file: string
          pick: 'start' | 'onset' | 'random' // where in the recording to start
          duration: number // seconds, capped at the recording's length
          fadeIn: number
          gain: number
          // Outdoor effects go through the location filter (a howl is muffled
          // indoors); local ones happen in the room with you.
          outdoor: boolean
      }
)

export const EFFECTS: Effect[] = [
    { key: 'thunderClap', label: 'Thunder clap', group: 'Weather', shortcut: '1', kind: 'thunder', closeness: 1 },
    { key: 'rumble', label: 'Distant rumble', group: 'Weather', shortcut: '2', kind: 'thunder', closeness: 0.1 },
    {
        key: 'gust',
        label: 'Wind gust',
        group: 'Weather',
        shortcut: '3',
        kind: 'clip',
        file: 'howling-wind',
        pick: 'random',
        duration: 6,
        fadeIn: 1.5,
        gain: 0.9,
        outdoor: true,
    },
    {
        key: 'wolf',
        label: 'Wolf howl',
        group: 'Creatures',
        shortcut: '4',
        kind: 'clip',
        file: 'wolf',
        pick: 'onset',
        duration: 8,
        fadeIn: 0.05,
        gain: 0.9,
        outdoor: true,
    },
    {
        key: 'owl',
        label: 'Owl',
        group: 'Creatures',
        shortcut: '5',
        kind: 'clip',
        file: 'owl',
        pick: 'onset',
        duration: 6,
        fadeIn: 0.05,
        gain: 0.8,
        outdoor: true,
    },
    {
        key: 'crows',
        label: 'Crows',
        group: 'Creatures',
        shortcut: '6',
        kind: 'clip',
        file: 'crows',
        pick: 'onset',
        duration: 6,
        fadeIn: 0.05,
        gain: 0.8,
        outdoor: true,
    },
    {
        key: 'horses',
        label: 'Horses galloping',
        group: 'Creatures',
        shortcut: '7',
        kind: 'clip',
        file: 'horse-gallop',
        pick: 'start',
        duration: 12,
        fadeIn: 2, // riders approaching
        gain: 0.9,
        outdoor: true,
    },
    {
        key: 'seagulls',
        label: 'Seagulls',
        group: 'Creatures',
        shortcut: '8',
        kind: 'clip',
        file: 'seagulls',
        pick: 'onset',
        duration: 6,
        fadeIn: 0.3,
        gain: 0.7,
        outdoor: true,
    },
    {
        key: 'chime',
        label: 'Magic chime',
        group: 'Magic',
        shortcut: '9',
        kind: 'clip',
        file: 'singing-bowl',
        pick: 'start',
        duration: 12,
        fadeIn: 0.02,
        gain: 0.5,
        outdoor: false,
    },
    {
        key: 'potion',
        label: 'Bubbling potion',
        group: 'Magic',
        shortcut: '0',
        kind: 'clip',
        file: 'bubbles',
        pick: 'start',
        duration: 6,
        fadeIn: 0.2,
        gain: 0.8,
        outdoor: false,
    },
]

export const allFiles = (): string[] => {
    const files = new Set<string>()
    for (const el of Object.values(ELEMENTS)) {
        if (el.kind === 'events') files.add(el.file)
        else el.layers.forEach((l) => files.add(l.file))
    }
    for (const ctx of Object.values(CONTEXTS)) ctx.ambience?.forEach((a) => files.add(a.file))
    for (const fx of EFFECTS) if (fx.kind === 'clip') files.add(fx.file)
    return [...files]
}

// Anything above zero reads as at least the first audible stage, so a faint
// setting never claims "None" while something is playing.
export const stageFor = (stages: Stage[], value: number) =>
    value > 0 && value < stages[1].at
        ? stages[1].label
        : stages.reduce((current, s) => (value >= s.at ? s : current), stages[0]).label
