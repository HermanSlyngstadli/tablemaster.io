import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import styled from 'styled-components'
import {
    Bird,
    CloudLightning,
    CloudRain,
    Feather,
    Flame,
    FlaskConical,
    Footprints,
    House,
    Link2,
    Moon,
    Mountain,
    Pause,
    Play,
    Save,
    Sparkles,
    Square,
    Sun,
    Tent,
    Users,
    Waves,
    Wind,
    X,
    Zap,
    type LucideIcon,
} from 'lucide-react'
import {
    DeckSurface,
    DeckTitle,
    Display,
    DisplayNotice,
    Knob,
    Pad,
    RadioPads,
    TextButton,
    VerticalFader,
    Well,
    WellLabel,
} from '../components/deck/Deck'
import { KeyedLink } from '../components/keys/KeyedLink'
import { keyAccessibleName, keyCode } from '../components/keys/keys'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { LibraryEntryChanges, LibraryRow, toKeyedEntry } from '../services/library'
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
import { useSoundscape } from '../soundscape/useSoundscape'
import { SWITCH_FADE } from '../soundscape/engine'

/*
 * Soundscape as a deck (design board "4 · Pad deck with faders", phone boards
 * 8, 9 and 14, and the Soundscape states in "7 · Deck states"). A display that
 * says what's playing, a mixer with the Overall weather knob and a fader per
 * element, and pads for scenes, where you are and effects.
 *
 * Green means sounding now: the Pause pad while playing, an effect pad while
 * its sound runs, the meters and the clock.
 */

// --- Data for the deck --------------------------------------------------------

const ELEMENT_ICON: Record<ElementKey, LucideIcon> = {
    rain: CloudRain,
    wind: Wind,
    thunder: Zap,
    fire: Flame,
    water: Waves,
    crowd: Users,
}

const CONTEXT_ICON: Record<ContextKey, LucideIcon> = { outside: Sun, roof: Tent, inside: House, cave: Mountain }

const EFFECT_ICON: Record<string, LucideIcon> = {
    thunderClap: Zap,
    rumble: CloudLightning,
    gust: Wind,
    wolf: Moon,
    owl: Feather,
    crows: Bird,
    horses: Footprints,
    seagulls: Waves,
    chime: Sparkles,
    potion: FlaskConical,
}

const GROUP_COLOUR: Record<Effect['group'], string> = {
    Weather: 'var(--tm-deck-sky)',
    Creatures: 'var(--tm-deck-ember)',
    Magic: 'var(--tm-deck-rose)',
}

const EFFECT_GROUPS = [...new Set(EFFECTS.map((e) => e.group))]
const CONTEXT_KEYS = Object.keys(CONTEXTS) as ContextKey[]
const ELEMENT_GROUPS: ElementGroup[] = ['Weather', 'Surroundings']
const METER_SEGMENTS = 14

const SAVED_KEY = 'soundscape-scenes'
const UNDO_MS = 6000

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

const sameSettings = (a: SoundscapeSettings, b: SoundscapeSettings) =>
    a.context === b.context && ELEMENT_KEYS.every((k) => Math.abs(a[k] - b[k]) < 0.005)

const elementStages = (s: SoundscapeSettings) =>
    ELEMENT_KEYS.filter((k) => s[k] > 0).map((k) => {
        const el = elementDef(k)
        const stage = stageFor(el.stages, s[k]).toLowerCase()
        return el.noun ? `${stage} ${el.noun}` : stage
    })

const describeScene = (s: SoundscapeSettings) =>
    [...elementStages(s), CONTEXTS[s.context].label.toLowerCase()].join(' · ')

/** What a saved scene keeps in its library entry. */
type SceneEntryData = { tool: 'sounds'; settings: SoundscapeSettings }

const isSceneEntry = (row: LibraryRow) => (row.data as { tool?: string } | null)?.tool === 'sounds'

const sceneFromEntry = (row: LibraryRow): Scene | null => {
    const settings = normalizeSettings((row.data as Partial<SceneEntryData> | null)?.settings)
    return settings ? { name: row.name, settings } : null
}

const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0

const clock = (seconds: number) => {
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = String(seconds % 60).padStart(2, '0')
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const listWords = (words: string[]) =>
    words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`

/** A just-saved mix, kept for Undo. */
type JustSaved =
    | { where: 'library'; row: LibraryRow; previous: LibraryEntryChanges | null }
    | { where: 'browser'; name: string; previous: Scene | null }

/** What the display says when something needs saying. */
type DisplayState = {
    tone?: 'error'
    title: string
    line: string
    action?: { label: string; onClick: () => void; disabled?: boolean }
}

// --- Layout -----------------------------------------------------------------

const TABLET = '(max-width: 1199px)'
const NARROW = '(max-width: 999px)'

const TopRow = styled.div`
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 16px 20px;
`

const TitleBlock = styled.div`
    flex: 0 0 auto;
    min-width: 150px;

    h1 {
        margin: 0;
        font: 700 30px / 1 var(--tm-font);
    }
    p {
        margin: 6px 0 0;
        font-size: 16px;
        color: var(--tm-on-plum-muted);
    }
`

const Screen = styled(Display)`
    flex: 1 1 360px;

    /* Narrower: title, volume and transport on one row, the display below */
    @media ${TABLET} {
        order: 1;
        flex-basis: 100%;
    }
    flex-direction: row;
    align-items: center;
    gap: 14px;
    min-height: 76px;
    padding: 8px 18px 8px 14px;
`

const ScreenText = styled.div<{ $tone?: 'error' }>`
    flex: 1 1 auto;
    min-width: 0;

    strong {
        display: block;
        font: 700 21px / 1.15 var(--tm-font);
        color: ${(p) => (p.$tone === 'error' ? 'var(--tm-deck-error)' : 'var(--tm-deck-selected)')};
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    span {
        display: block;
        font-size: 14px;
        line-height: 1.35;
        color: var(--tm-on-plum-muted);
    }
`

const Clock = styled.span<{ $live: boolean }>`
    flex: none;
    font: 700 22px / 1 var(--tm-font);
    font-variant-numeric: tabular-nums;
    color: ${(p) => (p.$live ? 'var(--tm-deck-live)' : 'var(--tm-on-plum-muted)')};
`

const KeySlot = styled.span`
    flex: none;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
`

const VolumeBlock = styled.div`
    flex: none;

    @media ${TABLET} {
        margin-left: auto;
    }
    display: flex;
    align-items: center;
    gap: 6px;

    span {
        font-size: 14px;
        font-weight: 700;
        color: var(--tm-on-plum-muted);
    }
`

const Transport = styled.div`
    flex: none;
    display: flex;
    gap: 10px;
`

const TransportPad = styled(Pad)`
    height: 76px;
    min-width: 104px;
    padding: 0 18px;
    font-size: 18px;

    > span {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
    }
`

const Mixer = styled(Well)`
    display: flex;
    gap: 12px;
    padding: 12px 16px 16px;

    @media ${NARROW} {
        flex-direction: column;
    }
`

const OverallColumn = styled.div`
    flex: 0 0 170px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 12px 0 10px;
    border-radius: 8px;
    background: linear-gradient(180deg, #2b2330, #221b26);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 0 0 1px #3a3240;

    @media ${NARROW} {
        flex: none;
        flex-direction: row;
        flex-wrap: wrap;
        padding: 10px 14px;
        gap: 6px 16px;
    }
`

const OverallText = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    text-align: center;

    @media ${NARROW} {
        flex: 1 1 220px;
        align-items: flex-start;
        text-align: left;
    }
`

const OverallLabel = styled.span`
    font: 700 15px / 1.2 var(--tm-font);
    color: var(--tm-on-plum);
`

const StageList = styled.ul`
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 2px 8px;
    max-width: 150px;
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        font-size: 13px;
        color: var(--tm-on-plum-muted);
    }
    li[aria-current='true'] {
        font-weight: 700;
        color: var(--tm-on-plum);
    }

    @media ${NARROW} {
        justify-content: flex-start;
        max-width: none;
    }
`

const Small = styled.span`
    font-size: 13px;
    line-height: 1.3;
    color: var(--tm-on-plum-muted);
`

const Readout = styled.div`
    width: calc(100% - 20px);
    padding: 4px 4px 5px;
    border-radius: 4px;
    background: var(--tm-deck-fader-track);
    box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.8);
    text-align: center;
    font-size: 14px;
    font-weight: 700;
    color: var(--tm-on-plum);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;

    @media ${NARROW} {
        width: auto;
        padding: 4px 10px 5px;
    }
`

const ChannelGroup = styled.div`
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
`

const GroupHeader = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 20px;

    &::after {
        content: '';
        flex: 1;
        height: 1px;
        background: #3a3240;
    }
`

const GroupLabel = styled.h3`
    margin: 0;
    font: 700 13px / 1.3 var(--tm-font);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--tm-on-plum-muted);
`

const Linked = styled.span`
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 13px;
    color: var(--tm-deck-sky);
`

const Strips = styled.div`
    display: flex;
    gap: 10px;
`

const Strip = styled.div`
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 12px 0 10px;
    border-radius: 8px;
    background: linear-gradient(180deg, #2b2330, #221b26);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 0 0 1px #3a3240;
`

const StripName = styled.label`
    display: flex;
    align-items: center;
    gap: 6px;
    font: 700 15px / 1.2 var(--tm-font);
    color: var(--tm-on-plum);
    cursor: pointer;
`

const FaderBay = styled.div`
    display: flex;
    gap: 6px;
    align-items: stretch;
`

const Ticks = styled.div`
    display: flex;
    flex-direction: column-reverse;
    justify-content: space-between;
    padding: 11px 0;

    span {
        width: 8px;
        height: 1.5px;
        background: var(--tm-on-plum-muted);
        opacity: 0.5;
    }
`

const Meter = styled.div`
    display: flex;
    flex-direction: column-reverse;
    gap: 3px;
    width: 6px;
    padding: 11px 0;
`

const Segment = styled.span<{ $on: boolean }>`
    flex: 1 1 0;
    border-radius: 1.5px;
    background: ${(p) => (p.$on ? 'var(--tm-deck-live)' : '#3a2433')};
`

const Lower = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 524px) 112px minmax(0, 1fr);
    grid-template-areas: 'scenes where effects';
    gap: 20px 24px;
    align-items: start;

    @media ${TABLET} {
        grid-template-columns: minmax(0, 1fr) 112px;
        grid-template-areas: 'scenes where' 'effects effects';
    }
`

const Area = styled.section<{ $area: string }>`
    grid-area: ${(p) => p.$area};
    min-width: 0;
`

const AreaHeader = styled.div`
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 14px;
    min-height: 44px;
    margin-bottom: 8px;
`

const SceneGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
`

const ScenePad = styled(Pad)`
    width: 100%;
    height: 84px;
    padding: 0;
    text-align: left;
`

const PadIcon = styled.span`
    position: absolute;
    top: 8px;
    right: 9px;
    display: flex;
`

const PadNumber = styled.span`
    position: absolute;
    top: 8px;
    left: 10px;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    opacity: 0.85;
`

const PadName = styled.span`
    position: absolute;
    left: 10px;
    right: 8px;
    bottom: 12px;
    font-size: 14px;
    line-height: 1.12;
`

const PadKey = styled.span`
    position: absolute;
    top: 7px;
    left: 9px;
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 6px;
    border-radius: 4px;
    background: #1d2b3b;
    border: 1px solid #36557a;
    color: var(--tm-deck-sky);
    font-size: 13px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
`

const SavedSlot = styled.div`
    position: relative;
    min-width: 0;
`

const DeleteSaved = styled.button.attrs({ type: 'button' })`
    position: absolute;
    top: 2px;
    right: 2px;
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--tm-on-plum-muted);
    cursor: pointer;

    &:hover {
        background: rgba(0, 0, 0, 0.25);
        color: var(--tm-on-plum);
    }
    &:focus-visible {
        outline: 2px solid var(--tm-key);
    }
`

const SaveTile = styled.button.attrs({ type: 'button' })`
    height: 84px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: 12px;
    border: 1.5px dashed var(--tm-deck-display-edge);
    background: transparent;
    color: var(--tm-on-plum-muted);
    font: 700 14px / 1.1 var(--tm-font);
    cursor: pointer;

    &:hover {
        color: var(--tm-on-plum);
        border-color: var(--tm-on-plum-muted);
    }
    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
`

const SaveForm = styled.form`
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px;
    border-radius: 12px;
    border: 1.5px solid var(--tm-deck-display-edge);

    input {
        flex: 1 1 180px;
        min-width: 0;
        min-height: 44px;
        padding: 0 12px;
        border: 0;
        border-radius: 8px;
        background: var(--tm-deck-display);
        box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.8), 0 0 0 1px var(--tm-deck-display-edge);
        color: var(--tm-on-plum);
        font: 500 16px / 1 var(--tm-font);
    }
    input:focus-visible {
        outline: 2px solid var(--tm-key);
    }
`

const WhereColumn = styled.div`
    display: flex;
    flex-direction: column;
    gap: 12px;
`

const WherePad = styled(Pad)`
    height: 78px;
    width: 100%;
    padding: 0 6px;
    font-size: 14px;

    > span {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
    }
`

const Legend = styled.span`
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

const Spacer = styled.span`
    flex: 1;
`

const EffectGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 12px;
`

const EffectPad = styled(Pad)`
    width: 100%;
    height: 96px;
    padding: 0;
    text-align: left;

    &[aria-disabled='true'] {
        cursor: default;
        opacity: 0.5;
    }
`

// Drains left to right over the effect's length, so you can see it playing.
const Progress = styled.span<{ $seconds: number }>`
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 5px;
    height: 4px;
    border-radius: 2px;
    background: rgba(28, 4, 19, 0.75);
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

const Unavailable = styled.span`
    display: block;
    margin-top: 2px;
    font-size: 13px;
    font-weight: 400;
    color: var(--tm-on-plum-muted);
`

const Hint = styled.p`
    margin: 12px 0 0;
    font-size: 14px;
    color: var(--tm-on-plum-muted);
`

// --- Phone ------------------------------------------------------------------

const PhoneScreen = styled(Display)`
    flex-direction: row;
    align-items: center;
    gap: 10px;
    padding: 10px 10px 10px 14px;

    ${ScreenText} strong {
        font-size: 18px;
        white-space: normal;
    }
`

const PhoneMeta = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 26px;
`

const PhoneTransport = styled(Pad)`
    width: 52px;
    height: 52px;
    min-height: 52px;
    padding: 0;
    display: grid;
    place-items: center;
`

const Tabs = styled.div`
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    padding: 4px;
    border-radius: 12px;
    background: var(--tm-deck-well);
    box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.7);
`

const Tab = styled(Pad)`
    min-height: 44px;
    font-size: 15px;
`

const PhoneEffects = styled.div`
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
`

const PhoneEffect = styled(EffectPad)`
    height: 76px;
`

const PhoneWhere = styled.div`
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
`

const PhoneWherePad = styled(WherePad)`
    height: 60px;
    font-size: 13px;
`

const PhoneScenes = styled.div`
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
`

const PhoneScenePad = styled(ScenePad)`
    height: 60px;
`

const PhoneOverall = styled(Display)`
    flex-direction: row;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
`

const MixRow = styled.div`
    display: grid;
    grid-template-columns: 96px minmax(0, 1fr) 84px;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    border-radius: 10px;
    background: linear-gradient(180deg, #2b2330, #221b26);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 0 0 1px #3a3240;

    output {
        text-align: right;
        font-size: 14px;
        font-weight: 700;
        color: var(--tm-on-plum);
    }
`

const HorizontalFader = styled.input.attrs({ type: 'range' })`
    width: 100%;
    height: 44px;
    margin: 0;
    accent-color: var(--tm-deck-selected);

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
`

const Stack = styled.div`
    display: flex;
    flex-direction: column;
    gap: 10px;
`

// --- Page -------------------------------------------------------------------

export const SoundscapePage = () => {
    const { user } = useAuth()
    const { campaign } = useCampaign()
    const library = useLibrary()
    const signedIn = !!user
    const phone = useMediaQuery('(max-width: 767px)')

    const [settings, setSettings] = useState<SoundscapeSettings>(DEFAULT_SETTINGS)
    // Scene pads crossfade; sliders follow your hand.
    const [fade, setFade] = useState(0)
    const sound = useSoundscape(settings, { fade })
    const switchTo = (next: SoundscapeSettings) => {
        setFade(SWITCH_FADE)
        setSettings(next)
    }
    const { status, running } = sound
    // Signed out, scenes are kept in this browser.
    const [localSaved, setLocalSaved] = useState<Scene[]>(loadSaved)
    const [saveName, setSaveName] = useState<string | null>(null)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    const [justSaved, setJustSaved] = useState<JustSaved | null>(null)
    const [undoing, setUndoing] = useState(false)
    const [announce, setAnnounce] = useState('')
    const [importHidden, setImportHidden] = useState(false)
    const [importing, setImporting] = useState(false)
    const [online, setOnline] = useState(() => navigator.onLine)
    const [tab, setTab] = useState<'effects' | 'scenes' | 'mix'>('effects')
    const nameInput = useRef<HTMLInputElement>(null)
    const naming = saveName !== null

    // Opening the save form was a deliberate click, so move focus into it.
    useEffect(() => {
        if (naming) nameInput.current?.focus()
    }, [naming])

    useEffect(() => localStorage.setItem(SAVED_KEY, JSON.stringify(localSaved)), [localSaved])

    useEffect(() => {
        const update = () => setOnline(navigator.onLine)
        window.addEventListener('online', update)
        window.addEventListener('offline', update)
        return () => {
            window.removeEventListener('online', update)
            window.removeEventListener('offline', update)
        }
    }, [])

    // The saved confirmation and its Undo last a few seconds.
    useEffect(() => {
        if (!justSaved) return
        const timer = window.setTimeout(() => setJustSaved(null), UNDO_MS)
        return () => window.clearTimeout(timer)
    }, [justSaved])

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
            setFade(SWITCH_FADE)
            setSettings(scene.settings)
            setOpenError(null)
        } else {
            setOpenError(`There's no saved scene ${openCode} in this campaign.`)
        }
    }, [openCode, library.loading, library.findByCode])

    const update = (patch: Partial<SoundscapeSettings>) => {
        setFade(0)
        setSettings((s) => ({ ...s, ...patch }))
    }
    const storm = stormPosition(settings)
    const stormStage = stageFor(STORM.stages, storm.position)

    // What's on the deck now: a saved scene (with its key), a built-in one, or a custom mix.
    const libraryMatch = signedIn
        ? libraryScenes.find(({ scene }) => sameSettings(settings, scene.settings))
        : undefined
    const sceneName =
        libraryMatch?.scene.name ??
        SCENES.find((s) => sameSettings(settings, s.settings))?.name ??
        (signedIn ? undefined : localSaved.find((s) => sameSettings(settings, s.settings))?.name)
    const title = sceneName ?? 'Custom mix'

    // --- Saving ------------------------------------------------------------------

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
        if (existing) {
            const previous = { description: existing.description, tags: existing.tags, data: existing.data }
            return { row: await library.update(existing.id, entryFields(sceneSettings)), previous }
        }
        return { row: await library.add({ category: 'A', name, ...entryFields(sceneSettings) }), previous: null }
    }

    const saveScene = async (e: React.FormEvent) => {
        e.preventDefault()
        const name = (saveName ?? '').trim().slice(0, 60)
        if (!name) return
        if (!signedIn) {
            // Same name replaces the old one, so you can update a scene.
            const previous = localSaved.find((s) => s.name === name) ?? null
            setLocalSaved((list) => [...list.filter((s) => s.name !== name), { name, settings }])
            setJustSaved({ where: 'browser', name, previous })
            setAnnounce(`Saved ${name} in this browser`)
            setSaveName(null)
            return
        }
        setSaving(true)
        setSaveError(null)
        try {
            const { row, previous } = await saveToLibrary(name, settings)
            setJustSaved({ where: 'library', row, previous })
            setAnnounce(`${previous ? 'Updated' : 'Saved as'} ${keyAccessibleName(toKeyedEntry(row))}`)
            setSaveName(null)
        } catch (err) {
            setSaveError(`Couldn't save the mix: ${(err as Error).message}`)
        } finally {
            setSaving(false)
        }
    }

    const undoSave = async () => {
        if (!justSaved) return
        if (justSaved.where === 'browser') {
            const { name, previous } = justSaved
            setLocalSaved((list) => [...list.filter((s) => s.name !== name), ...(previous ? [previous] : [])])
            setJustSaved(null)
            setAnnounce('Save undone')
            return
        }
        setUndoing(true)
        try {
            const { row, previous } = justSaved
            if (previous) await library.update(row.id, previous)
            else await library.remove(row.id)
            setJustSaved(null)
            setAnnounce('Save undone')
        } catch (err) {
            setSaveError(`Couldn't undo: ${(err as Error).message}`)
        } finally {
            setUndoing(false)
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

    // --- What the display says ----------------------------------------------------

    const playingNames = EFFECTS.filter((fx) => sound.playing[fx.key]).map((fx) => fx.label)
    const failedLabels = sound.failedKeys.map((k) => elementDef(k).label)
    const missing = EFFECTS.filter((fx) => sound.missingEffects.includes(fx.key))
    const devHint = import.meta.env.DEV ? ' The test sounds aren’t in git: run scripts/fetch-poc-sounds.sh.' : ''

    const displayState = ((): DisplayState | null => {
        if (justSaved) {
            const saved: DisplayState =
                justSaved.where === 'library'
                    ? {
                          title: `${justSaved.previous ? 'Updated' : 'Saved as'} ${keyCode(
                              toKeyedEntry(justSaved.row)
                          )} · ${justSaved.row.name}`,
                          line: 'It’s in your scenes and your library.',
                      }
                    : { title: `Saved · ${justSaved.name}`, line: 'It’s in your scenes, in this browser.' }
            return { ...saved, action: { label: 'Undo', onClick: undoSave, disabled: undoing } }
        }
        if (status.kind === 'error')
            return {
                tone: 'error',
                title: 'Sound couldn’t start',
                line: `Check your connection, then try again. Your mix is kept.${devHint}`,
                action: { label: 'Try again', onClick: sound.play },
            }
        if (!online)
            return {
                tone: 'error',
                title: 'You’re offline',
                line: 'What’s playing keeps going. Sounds you haven’t used yet can’t load until you’re back.',
            }
        if (failedLabels.length > 0)
            return {
                tone: 'error',
                title: `${listWords(failedLabels)} couldn’t load`,
                line: `Everything else is playing. ${listWords(failedLabels)} will be silent until ${
                    failedLabels.length === 1 ? 'it loads' : 'they load'
                }.${devHint}`,
                action: { label: 'Try again', onClick: sound.retry },
            }
        if (missing.length > 0) {
            const fx = missing[0]
            return {
                tone: 'error',
                title: `${fx.label} is unavailable`,
                line: `The ${fx.label} sound didn’t download. Pressing ${fx.shortcut} does nothing until it’s back.${devHint}`,
                action: { label: 'Try again', onClick: sound.retry },
            }
        }
        if (sound.loadError)
            return {
                tone: 'error',
                title: 'A sound couldn’t load',
                line: `Everything else is playing.${devHint}`,
                action: { label: 'Try again', onClick: sound.retry },
            }
        if (status.kind === 'loading')
            return {
                title: status.total ? `Loading sounds · ${status.loaded} of ${status.total}` : 'Loading sounds',
                line: 'Sounds download the first time. Effects wait until the mix is ready.',
                action: { label: 'Cancel', onClick: sound.stop },
            }
        if (status.kind === 'paused')
            return {
                title: `${title} · paused`,
                line: `Paused at ${clock(sound.elapsed)}. Effects are off while paused.`,
            }
        if (status.kind === 'idle')
            return {
                title: 'Pick a scene, or press Play',
                line: `${sceneName ?? 'Your mix'} is ready to go. Keys 1–0 play effects once sound is on.`,
            }
        return null
    })()

    const nowLine = [
        CONTEXTS[settings.context].label,
        ...(sceneName ? [] : [`near ${stormStage}`]),
        ...(playingNames.length ? [`${listWords(playingNames)} playing`] : []),
    ].join(' · ')

    const showClock = running || status.kind === 'paused'

    const keyChip = libraryMatch && <KeyedLink entry={toKeyedEntry(libraryMatch.row)} dense />

    const screenText = (
        <ScreenText $tone={displayState?.tone}>
            <strong>{displayState?.title ?? title}</strong>
            <span>{displayState?.line ?? nowLine}</span>
        </ScreenText>
    )

    const screenAction = displayState?.action && (
        <TextButton onClick={displayState.action.onClick} disabled={displayState.action.disabled}>
            {displayState.action.label}
        </TextButton>
    )

    // --- Controls ---------------------------------------------------------------

    const playLabel = running ? 'Pause' : status.kind === 'loading' ? 'Loading' : 'Play'

    const overallKnob = (size: number) => (
        <Knob
            labelledBy="overall-label"
            value={storm.position}
            onChange={(v) => update(stormSettings(v))}
            valueText={storm.custom ? `Custom mix, near ${stormStage}` : stormStage}
            size={size}
        />
    )

    const elementIcon = (key: ElementKey, size = 16) => {
        const Icon = ELEMENT_ICON[key]
        const colour = elementDef(key).group === 'Weather' ? 'var(--tm-deck-sky)' : 'var(--tm-on-plum-muted)'
        return <Icon size={size} aria-hidden style={{ color: colour, flex: 'none' }} />
    }

    const strip = (key: ElementKey) => {
        const el = elementDef(key)
        const value = settings[key]
        const stage = stageFor(el.stages, value)
        const lit = running && !sound.failedKeys.includes(key) ? Math.round(value * METER_SEGMENTS) : 0
        const loading = sound.loadingKeys.includes(key)
        return (
            <Strip key={key}>
                <StripName htmlFor={`el-${key}`}>
                    {elementIcon(key)}
                    {el.label}
                </StripName>
                <FaderBay>
                    <Ticks aria-hidden>
                        {el.stages.map((s) => (
                            <span key={s.label} />
                        ))}
                    </Ticks>
                    <VerticalFader
                        id={`el-${key}`}
                        min={0}
                        max={100}
                        value={Math.round(value * 100)}
                        aria-valuetext={stage}
                        onChange={(e) => update({ [key]: Number(e.target.value) / 100 })}
                    />
                    <Meter aria-hidden>
                        {Array.from({ length: METER_SEGMENTS }, (_, i) => (
                            <Segment key={i} $on={i < lit} />
                        ))}
                    </Meter>
                </FaderBay>
                <Readout aria-hidden>{loading ? 'Loading…' : stage}</Readout>
            </Strip>
        )
    }

    const scenePad = (scene: Scene, options: { code?: string; compact?: boolean } = {}) => {
        const active = sameSettings(settings, scene.settings)
        const Icon = CONTEXT_ICON[scene.settings.context]
        const PadComponent = options.compact ? PhoneScenePad : ScenePad
        return (
            <PadComponent
                $lit={active}
                aria-pressed={active}
                aria-label={options.code ? `${options.code} ${scene.name}` : undefined}
                title={describeScene(scene.settings)}
                onClick={() => switchTo(scene.settings)}
            >
                {options.code ? (
                    <PadKey aria-hidden>{options.code}</PadKey>
                ) : (
                    <PadIcon aria-hidden style={{ color: active ? 'inherit' : 'var(--tm-on-plum-muted)' }}>
                        <Icon size={16} />
                    </PadIcon>
                )}
                <PadName>{scene.name}</PadName>
            </PadComponent>
        )
    }

    const savedPads = (compact: boolean) =>
        signedIn
            ? libraryScenes.map(({ row, scene }) => (
                  <SavedSlot key={row.id}>{scenePad(scene, { code: keyCode(toKeyedEntry(row)), compact })}</SavedSlot>
              ))
            : localSaved.map((scene) => (
                  <SavedSlot key={scene.name}>
                      {scenePad(scene, { compact })}
                      <DeleteSaved
                          aria-label={`Delete ${scene.name}`}
                          title="Delete"
                          onClick={() => setLocalSaved((list) => list.filter((s) => s.name !== scene.name))}
                      >
                          <X size={16} aria-hidden />
                      </DeleteSaved>
                  </SavedSlot>
              ))

    const saveControl =
        saveName === null ? (
            <SaveTile
                onClick={() => setSaveName(`My mix ${(signedIn ? libraryScenes : localSaved).length + 1}`)}
                style={phone ? { height: 60 } : undefined}
            >
                <Save size={18} aria-hidden />
                Save this mix
            </SaveTile>
        ) : (
            <SaveForm onSubmit={saveScene}>
                <input
                    aria-label="Name for this mix"
                    value={saveName}
                    maxLength={60}
                    ref={nameInput}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setSaveName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && setSaveName(null)}
                />
                <Pad
                    $lit
                    disabled={!saveName.trim() || saving}
                    onClick={() => nameInput.current?.form?.requestSubmit()}
                >
                    {saving ? 'Saving…' : 'Save'}
                </Pad>
                <TextButton onClick={() => setSaveName(null)}>Cancel</TextButton>
            </SaveForm>
        )

    const sceneNotices = (
        <>
            {showImport && (
                <DisplayNotice style={{ margin: '0 0 12px' }}>
                    <div>
                        <strong>
                            {localSaved.length === 1 ? 'One mix is' : `${localSaved.length} mixes are`} saved only in
                            this browser.
                        </strong>{' '}
                        Add {localSaved.length === 1 ? 'it' : 'them'} to {campaign?.name ?? 'your campaign'} so{' '}
                        {localSaved.length === 1 ? 'it gets a key' : 'each gets a key'}.
                    </div>
                    <TextButton onClick={importLocal} disabled={importing}>
                        {importing ? 'Adding…' : 'Add to library'}
                    </TextButton>
                    <TextButton onClick={() => setImportHidden(true)} disabled={importing}>
                        Not now
                    </TextButton>
                </DisplayNotice>
            )}
            {saveError && (
                <DisplayNotice $tone="error" role="alert" style={{ margin: '0 0 12px' }}>
                    <div>{saveError}</div>
                </DisplayNotice>
            )}
            {openError && (
                <DisplayNotice $tone="error" style={{ margin: '0 0 12px' }}>
                    <div>{openError}</div>
                </DisplayNotice>
            )}
        </>
    )

    const where = (Container: React.ElementType, PadComponent: typeof WherePad) => (
        <RadioPads<ContextKey>
            label="Where"
            value={settings.context}
            options={CONTEXT_KEYS}
            onChange={(context) => update({ context })}
            container={Container}
            renderPad={(key, { ref, ...props }) => {
                const Icon = CONTEXT_ICON[key]
                return (
                    <PadComponent key={key} ref={ref} title={CONTEXTS[key].description} {...props}>
                        <span>
                            <Icon size={18} aria-hidden />
                            {phone && key === 'roof' ? 'Roof' : CONTEXTS[key].label}
                        </span>
                    </PadComponent>
                )
            }}
        />
    )

    const effectPad = (fx: Effect, compact: boolean) => {
        const live = !!sound.playing[fx.key]
        const unavailable = sound.missingEffects.includes(fx.key)
        const Icon = EFFECT_ICON[fx.key] ?? Sparkles
        const PadComponent = compact ? PhoneEffect : EffectPad
        return (
            <PadComponent
                key={fx.key}
                $live={live}
                $edge={GROUP_COLOUR[fx.group]}
                aria-keyshortcuts={fx.shortcut}
                aria-pressed={live}
                aria-label={live ? `Stop ${fx.label}` : undefined}
                aria-disabled={unavailable || undefined}
                disabled={!running}
                onClick={() => !unavailable && sound.press(fx)}
            >
                <PadNumber aria-hidden>{fx.shortcut}</PadNumber>
                <PadIcon aria-hidden style={{ color: live ? 'inherit' : GROUP_COLOUR[fx.group] }}>
                    <Icon size={18} />
                </PadIcon>
                <PadName>
                    {fx.label}
                    {unavailable && <Unavailable>Unavailable</Unavailable>}
                </PadName>
                {live && (
                    <Progress key={sound.playing[fx.key].id} $seconds={sound.playing[fx.key].seconds} aria-hidden />
                )}
            </PadComponent>
        )
    }

    const effectsHint = running
        ? 'Tap a lit pad to stop it. Keys 1–0 play the pads, except while you’re typing.'
        : 'Press Play to use effects. Keys 1–0 play the pads once sound is on.'

    const statusRegion = (
        <span className="ds-sr-only" role="status">
            {announce}
        </span>
    )

    // --- Phone --------------------------------------------------------------------

    if (phone) {
        return (
            <DeckSurface>
                {statusRegion}
                <h1 className="ds-sr-only">Soundscape</h1>
                <PhoneScreen>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        {(keyChip || showClock) && (
                            <PhoneMeta>
                                {keyChip}
                                {showClock && <Clock $live={running}>{clock(sound.elapsed)}</Clock>}
                            </PhoneMeta>
                        )}
                        {screenText}
                        {screenAction}
                    </div>
                    <PhoneTransport
                        $live={running}
                        $lit={!running}
                        aria-label={playLabel}
                        onClick={sound.toggle}
                        disabled={status.kind === 'loading'}
                    >
                        {running ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}
                    </PhoneTransport>
                    <PhoneTransport aria-label="Stop" onClick={sound.stop} disabled={status.kind === 'idle'}>
                        <Square size={16} aria-hidden fill="currentColor" />
                    </PhoneTransport>
                </PhoneScreen>

                <Tabs role="tablist" aria-label="Soundscape">
                    {(['effects', 'scenes', 'mix'] as const).map((t) => (
                        <Tab
                            key={t}
                            role="tab"
                            id={`tab-${t}`}
                            aria-selected={tab === t}
                            aria-controls={`panel-${t}`}
                            $lit={tab === t}
                            onClick={() => setTab(t)}
                        >
                            {t === 'effects' ? 'Effects' : t === 'scenes' ? 'Scenes' : 'Mix'}
                        </Tab>
                    ))}
                </Tabs>

                <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
                    {tab === 'effects' && (
                        <>
                            <PhoneEffects>
                                {EFFECTS.map((fx) => effectPad(fx, true))}
                                <PhoneEffect
                                    onClick={sound.stopAllEffects}
                                    disabled={playingNames.length === 0}
                                    $edge="var(--tm-deck-live)"
                                >
                                    <PadIcon aria-hidden>
                                        <Square size={14} fill="currentColor" />
                                    </PadIcon>
                                    <PadName>Stop all</PadName>
                                </PhoneEffect>
                            </PhoneEffects>
                            <Hint>{running ? 'Tap a lit pad to stop it.' : 'Press Play to use effects.'}</Hint>
                        </>
                    )}

                    {tab === 'scenes' && (
                        <Stack>
                            <PhoneOverall>
                                {overallKnob(56)}
                                <div>
                                    <OverallLabel id="overall-label">
                                        Overall weather · {storm.custom ? `near ${stormStage}` : stormStage}
                                    </OverallLabel>
                                    <Small style={{ display: 'block' }}>Moves rain, wind and thunder together</Small>
                                </div>
                            </PhoneOverall>
                            {where(PhoneWhere, PhoneWherePad)}
                            {sceneNotices}
                            <PhoneScenes>
                                {SCENES.map((scene) => (
                                    <React.Fragment key={scene.name}>
                                        {scenePad(scene, { compact: true })}
                                    </React.Fragment>
                                ))}
                                {savedPads(true)}
                                {saveControl}
                            </PhoneScenes>
                        </Stack>
                    )}

                    {tab === 'mix' && (
                        <Stack>
                            {ELEMENT_KEYS.map((key) => {
                                const el = elementDef(key)
                                const stage = stageFor(el.stages, settings[key])
                                return (
                                    <MixRow key={key}>
                                        <StripName htmlFor={`mix-${key}`}>
                                            {elementIcon(key)}
                                            {el.label}
                                        </StripName>
                                        <HorizontalFader
                                            id={`mix-${key}`}
                                            min={0}
                                            max={100}
                                            value={Math.round(settings[key] * 100)}
                                            aria-valuetext={stage}
                                            onChange={(e) => update({ [key]: Number(e.target.value) / 100 })}
                                        />
                                        <output htmlFor={`mix-${key}`}>{stage}</output>
                                    </MixRow>
                                )
                            })}
                            <MixRow>
                                <StripName as="span" id="phone-volume">
                                    Volume
                                </StripName>
                                <HorizontalFader
                                    aria-labelledby="phone-volume"
                                    min={0}
                                    max={1}
                                    step={0.01}
                                    value={sound.volume}
                                    aria-valuetext={`${Math.round(sound.volume * 100)} percent`}
                                    onChange={(e) => sound.setVolume(Number(e.target.value))}
                                />
                                <output>{Math.round(sound.volume * 100)}%</output>
                            </MixRow>
                        </Stack>
                    )}
                </div>
            </DeckSurface>
        )
    }

    // --- Tablet and desktop ------------------------------------------------------

    return (
        <DeckSurface>
            {statusRegion}
            <TopRow>
                <TitleBlock>
                    <DeckTitle title="Soundscape" />
                    <p>Pads for the table</p>
                </TitleBlock>

                <Screen>
                    {keyChip && <KeySlot>{keyChip}</KeySlot>}
                    {screenText}
                    {screenAction}
                    {showClock && (
                        <Clock $live={running} aria-label={`Playing for ${clock(sound.elapsed)}`}>
                            {clock(sound.elapsed)}
                        </Clock>
                    )}
                </Screen>

                <VolumeBlock>
                    <Knob
                        label="Volume"
                        light
                        dotColour="var(--tm-deck-selected)"
                        value={sound.volume}
                        onChange={sound.setVolume}
                        valueText={`${Math.round(sound.volume * 100)} percent`}
                    />
                    <span aria-hidden>Volume</span>
                </VolumeBlock>

                <Transport>
                    <TransportPad
                        $live={running}
                        $lit={!running}
                        onClick={sound.toggle}
                        disabled={status.kind === 'loading'}
                    >
                        <span>
                            {running ? <Pause size={20} aria-hidden /> : <Play size={20} aria-hidden />}
                            {playLabel}
                        </span>
                    </TransportPad>
                    <TransportPad onClick={sound.stop} disabled={status.kind === 'idle'}>
                        <span>
                            <Square size={14} aria-hidden fill="currentColor" />
                            Stop
                        </span>
                    </TransportPad>
                </Transport>
            </TopRow>

            <Mixer as="section" aria-label="Mixer">
                <OverallColumn>
                    <OverallLabel id="overall-label">{STORM.label}</OverallLabel>
                    {overallKnob(92)}
                    <OverallText>
                        <StageList aria-hidden>
                            {STORM.stages.map((s) => (
                                <li key={s.label} aria-current={!storm.custom && s.label === stormStage}>
                                    {s.label}
                                </li>
                            ))}
                        </StageList>
                        <Small>Moves rain, wind and thunder together</Small>
                        <Readout aria-hidden>{storm.custom ? 'Custom mix' : stormStage}</Readout>
                    </OverallText>
                </OverallColumn>
                {ELEMENT_GROUPS.map((group) => (
                    <ChannelGroup key={group} role="group" aria-labelledby={`group-${group}`}>
                        <GroupHeader>
                            <GroupLabel id={`group-${group}`}>{group}</GroupLabel>
                            {group === 'Weather' && !storm.custom && (
                                <Linked>
                                    <Link2 size={14} aria-hidden />
                                    Linked to Overall weather
                                </Linked>
                            )}
                        </GroupHeader>
                        <Strips>{ELEMENT_KEYS.filter((k) => elementDef(k).group === group).map(strip)}</Strips>
                    </ChannelGroup>
                ))}
            </Mixer>

            <Lower>
                <Area $area="scenes" aria-labelledby="scenes-label">
                    <AreaHeader>
                        <WellLabel id="scenes-label">Scenes</WellLabel>
                    </AreaHeader>
                    {sceneNotices}
                    <SceneGrid>
                        {SCENES.map((scene) => (
                            <React.Fragment key={scene.name}>{scenePad(scene)}</React.Fragment>
                        ))}
                        {savedPads(false)}
                        {saveControl}
                    </SceneGrid>
                    {!signedIn && (
                        <Hint>Saved in this browser only. Sign in to keep mixes in your library, each with a key.</Hint>
                    )}
                </Area>

                <Area $area="where" aria-labelledby="where-label">
                    <AreaHeader>
                        <WellLabel id="where-label">Where</WellLabel>
                    </AreaHeader>
                    {where(WhereColumn, WherePad)}
                </Area>

                <Area $area="effects" aria-labelledby="effects-label">
                    <AreaHeader>
                        <WellLabel id="effects-label">Effects</WellLabel>
                        {EFFECT_GROUPS.map((group) => (
                            <Legend key={group} style={{ '--dot': GROUP_COLOUR[group] } as React.CSSProperties}>
                                {group}
                            </Legend>
                        ))}
                        <Spacer />
                        <Pad
                            $edge="var(--tm-deck-live)"
                            onClick={sound.stopAllEffects}
                            disabled={playingNames.length === 0}
                        >
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <Square size={12} aria-hidden fill="currentColor" />
                                Stop all
                            </span>
                        </Pad>
                    </AreaHeader>
                    <EffectGrid>{EFFECTS.map((fx) => effectPad(fx, false))}</EffectGrid>
                    <Hint>{effectsHint}</Hint>
                </Area>
            </Lower>
        </DeckSurface>
    )
}
