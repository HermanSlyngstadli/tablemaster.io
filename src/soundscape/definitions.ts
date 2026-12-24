// What the soundscape is made of, as data. The engine (engine.ts) knows how to
// mix; this file decides *what* each slider means. Adding a new element
// (wildlife, sea...) should only need a new entry here plus its sound files.

export type ContextKey = 'outside' | 'roof' | 'inside' | 'cave'

// Piecewise-linear volume curve over the slider: [position 0–1, gain 0–1].
export type Curve = [number, number][]

export type LoopLayer = {
    file: string
    // Volume over the slider. Recordings are levelled to a common loudness
    // first, so 1 means "as loud as a typical layer", whatever the source.
    curve: Curve
    // Playback speed: below 1 is deeper and bigger (a roaring blaze from a
    // campfire), above 1 smaller and brighter (a trickle from a river).
    rate?: number
    // Per-location multiplier. Missing = 1. Lets e.g. "rain on tent" exist
    // only under a roof, or the open-air rain thin out indoors.
    where?: Partial<Record<ContextKey, number>>
    // Loop only this stretch of the recording, in seconds, for files that
    // change partway (rain that dies down near the end).
    span?: [number, number]
    // Sounds of the place you're in (rain on *your* tent/window, cave drips)
    // bypass the outdoor muffling — only far-away sounds get filtered.
    local?: boolean
}

export const evalCurve = (curve: Curve, x: number): number => {
    if (x <= curve[0][0]) return curve[0][1]
    for (let i = 1; i < curve.length; i++) {
        const [x1, y1] = curve[i]
        const [x0, y0] = curve[i - 1]
        if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    }
    return curve[curve.length - 1][1]
}

export type Stage = { at: number; label: string }

export type ElementGroup = 'Weather' | 'Surroundings'

// Added after the stage in scene descriptions where the stage alone is
// unclear: "busy" → "busy crowd".
type Describe = { noun?: string }

export type LoopElement = Describe & {
    kind: 'loops'
    label: string
    group: ElementGroup
    // Default for the layers: the sound is right where you are (a fire, a
    // crowd), so walls don't muffle it.
    local?: boolean
    stages: Stage[]
    layers: LoopLayer[]
    // Slow random swells in volume and brightness, scaled by intensity
    // (wind gusts, a flickering fire). 0 = steady.
    gustiness?: number
    // Gusts also open and close a low-pass, so wind gets brighter as it
    // swells. Off for fire, which only flickers in volume.
    gustFilter?: boolean
}

export type EventElement = Describe & {
    kind: 'events'
    label: string
    group: ElementGroup
    stages: Stage[]
    file: string
}

export const ELEMENTS = {
    rain: {
        kind: 'loops',
        label: 'Rain',
        group: 'Weather',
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
                span: [10, 125], // the rain eases off after two minutes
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
        group: 'Weather',
        gustiness: 0.6,
        gustFilter: true,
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
        group: 'Weather',
        file: 'thunder',
        stages: [
            { at: 0, label: 'None' },
            { at: 0.1, label: 'Distant' },
            { at: 0.35, label: 'Rolling' },
            { at: 0.6, label: 'Close' },
            { at: 0.85, label: 'Violent' },
        ],
    },
    fire: {
        kind: 'loops',
        label: 'Fire',
        group: 'Surroundings',
        local: true,
        gustiness: 0.35, // flicker
        stages: [
            { at: 0, label: 'None' },
            { at: 0.1, label: 'Embers' },
            { at: 0.35, label: 'Campfire' },
            { at: 0.6, label: 'Bonfire' },
            { at: 0.85, label: 'Blaze' },
        ],
        layers: [
            {
                file: 'campfire',
                curve: [
                    [0.03, 0],
                    [0.12, 0.3],
                    [0.4, 0.7],
                    [0.7, 0.75],
                    [1, 0.6],
                ],
            },
            {
                // The same fire slowed down: a deeper, bigger roar.
                file: 'campfire',
                rate: 0.65,
                curve: [
                    [0.45, 0],
                    [0.75, 0.5],
                    [1, 0.95],
                ],
            },
        ],
    },
    water: {
        kind: 'loops',
        label: 'Water',
        group: 'Surroundings',
        stages: [
            { at: 0, label: 'None' },
            { at: 0.1, label: 'Trickle' },
            { at: 0.35, label: 'Stream' },
            { at: 0.6, label: 'River' },
            { at: 0.85, label: 'Waterfall' },
        ],
        layers: [
            {
                // The river sped up: smaller and brighter.
                file: 'river',
                rate: 1.3,
                curve: [
                    [0.03, 0],
                    [0.12, 0.25],
                    [0.35, 0.5],
                    [0.55, 0.2],
                    [0.7, 0],
                ],
            },
            {
                file: 'river',
                curve: [
                    [0.25, 0],
                    [0.5, 0.65],
                    [0.8, 0.75],
                    [1, 0.5],
                ],
            },
            {
                file: 'waterfall',
                curve: [
                    [0.6, 0],
                    [0.85, 0.7],
                    [1, 1],
                ],
            },
        ],
    },
    crowd: {
        kind: 'loops',
        label: 'Crowd',
        group: 'Surroundings',
        noun: 'crowd',
        local: true,
        stages: [
            { at: 0, label: 'None' },
            { at: 0.1, label: 'Murmur' },
            { at: 0.35, label: 'Chatter' },
            { at: 0.6, label: 'Busy' },
            { at: 0.85, label: 'Roaring' },
        ],
        layers: [
            {
                file: 'cafe',
                curve: [
                    [0.03, 0],
                    [0.12, 0.3],
                    [0.35, 0.45],
                    [0.6, 0.2],
                    [0.8, 0],
                ],
            },
            {
                file: 'restaurant',
                curve: [
                    [0.2, 0],
                    [0.4, 0.55],
                    [0.7, 0.5],
                    [0.9, 0.2],
                ],
            },
            {
                file: 'crowded-bar',
                curve: [
                    [0.45, 0],
                    [0.7, 0.7],
                    [1, 0.85],
                ],
            },
            {
                file: 'crowd',
                curve: [
                    [0.7, 0],
                    [1, 0.75],
                ],
            },
        ],
    },
} satisfies Record<string, LoopElement | EventElement>

export type ElementKey = keyof typeof ELEMENTS
export const ELEMENT_KEYS = Object.keys(ELEMENTS) as ElementKey[]
export const elementDef = (key: ElementKey): LoopElement | EventElement => ELEMENTS[key]

export const elementFiles = (key: ElementKey): string[] => {
    const el = elementDef(key)
    return el.kind === 'events' ? [el.file] : [...new Set(el.layers.map((l) => l.file))]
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

export type Scene = { name: string; settings: SoundscapeSettings }

// Anything not mentioned is off.
const mix = (values: Partial<Record<ElementKey, number>>, context: ContextKey): SoundscapeSettings => ({
    ...(Object.fromEntries(ELEMENT_KEYS.map((k) => [k, values[k] ?? 0])) as Record<ElementKey, number>),
    context,
})

// Fills in elements added after a scene was saved, and drops junk.
export const normalizeSettings = (raw: unknown): SoundscapeSettings | null => {
    if (!raw || typeof raw !== 'object') return null
    const r = raw as Record<string, unknown>
    const context = typeof r.context === 'string' && r.context in CONTEXTS ? (r.context as ContextKey) : 'outside'
    const values: Partial<Record<ElementKey, number>> = {}
    for (const k of ELEMENT_KEYS) {
        const v = r[k]
        if (typeof v === 'number' && Number.isFinite(v)) values[k] = Math.min(1, Math.max(0, v))
    }
    return mix(values, context)
}

// Presets are just combinations of the controls — no files of their own.
export const SCENES: Scene[] = [
    { name: 'Clear skies', settings: mix({ wind: 0.12 }, 'outside') },
    { name: 'Gentle drizzle', settings: mix({ rain: 0.18, wind: 0.15 }, 'outside') },
    { name: 'Brewing storm', settings: mix({ wind: 0.7, thunder: 0.3 }, 'outside') },
    { name: 'Dry thunder', settings: mix({ wind: 0.3, thunder: 0.55 }, 'outside') },
    { name: 'Thunderstorm', settings: mix({ rain: 0.75, wind: 0.6, thunder: 0.7 }, 'outside') },
    { name: 'Camp under canvas', settings: mix({ rain: 0.4, wind: 0.25, thunder: 0.1 }, 'roof') },
    { name: 'Campfire under the stars', settings: mix({ fire: 0.4, wind: 0.1 }, 'outside') },
    { name: 'Riverside camp', settings: mix({ fire: 0.4, water: 0.5, wind: 0.15 }, 'outside') },
    { name: 'By the waterfall', settings: mix({ water: 0.92, wind: 0.2 }, 'outside') },
    { name: 'Busy tavern', settings: mix({ crowd: 0.65, fire: 0.38 }, 'inside') },
    {
        name: 'Storm outside the inn',
        settings: mix({ rain: 0.65, wind: 0.45, thunder: 0.45, crowd: 0.3, fire: 0.38 }, 'inside'),
    },
    { name: 'Sheltering in a cave', settings: mix({ rain: 0.85, wind: 0.7, thunder: 0.6, fire: 0.25 }, 'cave') },
]

export const DEFAULT_SETTINGS: SoundscapeSettings = SCENES[1].settings

// One slider for the whole storm. Each position maps to rain, wind and
// thunder; the separate sliders stay available to fine-tune the result.
export const STORM = {
    label: 'Overall weather',
    stages: [
        { at: 0, label: 'Calm' },
        { at: 0.2, label: 'Overcast' },
        { at: 0.45, label: 'Rainy' },
        { at: 0.7, label: 'Stormy' },
        { at: 0.9, label: 'Tempest' },
    ] as Stage[],
    curves: {
        rain: [
            [0.1, 0],
            [0.25, 0.15],
            [0.5, 0.42],
            [0.75, 0.72],
            [1, 0.95],
        ],
        wind: [
            [0, 0.05],
            [0.3, 0.25],
            [0.6, 0.5],
            [0.85, 0.75],
            [1, 0.92],
        ],
        thunder: [
            [0.5, 0],
            [0.65, 0.2],
            [0.85, 0.6],
            [1, 0.85],
        ],
    } as Record<'rain' | 'wind' | 'thunder', Curve>,
}

const round2 = (v: number) => Math.round(v * 100) / 100

export const stormSettings = (position: number) => ({
    rain: round2(evalCurve(STORM.curves.rain, position)),
    wind: round2(evalCurve(STORM.curves.wind, position)),
    thunder: round2(evalCurve(STORM.curves.thunder, position)),
})

// Where the storm slider sits for the current weather: the closest position,
// and whether the weather has been tuned away from it by hand.
export const stormPosition = (s: SoundscapeSettings): { position: number; custom: boolean } => {
    let best = { position: 0, error: Infinity }
    for (let i = 0; i <= 100; i++) {
        const w = stormSettings(i / 100)
        const error = Math.max(Math.abs(w.rain - s.rain), Math.abs(w.wind - s.wind), Math.abs(w.thunder - s.thunder))
        if (error < best.error) best = { position: i / 100, error }
    }
    return { position: best.position, custom: best.error > 0.03 }
}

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
          // Where in the recording to start; a number is a fixed time in
          // seconds, for files with silence before the sound.
          pick: 'start' | 'onset' | 'random' | number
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
        pick: 0.9, // skips the second of silence before the howl
        duration: 7.2,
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
        pick: 14.6, // the recording opens with 14 s of silence before the strike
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

export const effectFiles = (): string[] => [
    ...new Set(EFFECTS.flatMap((fx) => (fx.kind === 'clip' ? [fx.file] : elementFiles('thunder')))),
]

// Anything above zero reads as at least the first audible stage, so a faint
// setting never claims "None" while something is playing.
export const stageFor = (stages: Stage[], value: number) =>
    value > 0 && value < stages[1].at
        ? stages[1].label
        : stages.reduce((current, s) => (value >= s.at ? s : current), stages[0]).label
