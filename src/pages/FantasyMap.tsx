import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import styled from 'styled-components'
import {
    BookOpen,
    Check,
    ChevronLeft,
    Layers,
    Lock,
    MoreHorizontal,
    RefreshCw,
    SlidersHorizontal,
    MapPin,
} from 'lucide-react'
import { MapCanvas, MapHighlight, PlaceNames, PlaceToName, placeKey } from '../components/mapgen/MapCanvas'
import {
    ChangeKingdomPanel,
    ContentsPanel,
    ContentsTab,
    CulturePanel,
    KingdomPanel,
    NEW_KINGDOM,
    RegionPanel,
} from '../components/mapgen/MapPanels'
import { KeyedLink } from '../components/keys/KeyedLink'
import {
    Display,
    DisplayNotice,
    Fader as DeckFader,
    Kbd,
    Pad,
    RadioPads,
    TextButton,
    WellLabel,
    isFieldKey,
} from '../components/deck/Deck'
import { Notice } from '../components/Notice'
import { Button } from '../components/Button'
import { PanelActions, SavesAs, ToolPanel } from '../components/ToolPanel'
import { NamePicker } from '../components/names/NamePicker'
import { keyAccessibleName, keyCode } from '../components/keys/keys'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { PLACES } from '../names/sources'
import { defaultMapConfig, MapConfig } from '../mapgen/generate'
import { TemplateName, TEMPLATES } from '../mapgen/heightmap'
import { randomSeed } from '../mapgen/rng'
import { defaultRenderOptions, RenderOptions } from '../mapgen/renderOptions'
import { useGeneratedMap } from '../mapgen/useGeneratedMap'
import { CultureEdit, MapEdits, neighbouringKingdoms, nextKingdomId } from '../mapgen/politics'
import { NamingStyle, resolveNamingStyle } from '../mapgen/naming'
import { basisFromStyle, NameBasis, nameIdeas } from '../mapgen/nameIdeas'
import { LibraryRow, nextKeyNumber, toKeyedEntry } from '../services/library'
import { Json } from '../database-generated.types'

/*
 * The map generator as a deck (design boards 19 "a new draft", 22 "People
 * step, land locked", 23 "Confirmed map", and phones 20 and 21).
 *
 * A new map is a draft made in two steps. Land: the coast, rivers and climate.
 * Use this map locks the land and moves on to People: settlements, kingdoms
 * and cultures, which can be redrawn without touching the coast. Use this map
 * again confirms it; signed in, it becomes an M entry. A confirmed map's land
 * and people stay as they are: only its places get kept and named.
 */

// --- Data ---------------------------------------------------------------------

/** A settlement named in the library: its cell, the generated name (so the name only sticks to the same settlement) and its L entry. */
type PlaceRef = { cell: number; generated: string; entry: string }

/** What a saved map keeps in its library entry: enough to draw it again exactly. */
type MapEntryData = {
    tool: 'maps'
    config: MapConfig
    render: RenderOptions
    places?: PlaceRef[]
    /** Changes to kingdoms, regions and cultures (see politics.ts). */
    edits?: MapEdits
}

/** What a kingdom kept from a map keeps in its L entry. */
type KingdomEntryData = { tool: 'maps'; kind: 'kingdom'; map: { entry: string; kingdom: number } }

/** Which card a confirmed map has open over its top right corner. */
type AreaPanel =
    | { kind: 'kingdom'; id: number }
    | { kind: 'change'; id: number }
    | { kind: 'province'; id: number }
    | { kind: 'culture'; id: number }
    | { kind: 'contents' }
    | null

/** What a location named on a map keeps in its entry. */
type PlaceEntryData = {
    tool: 'names'
    kind: 'places'
    style: string | null
    map: { entry: string | null; cell: number }
}

// The map's naming styles are a subset of the name generator's place styles.
const PICKER_STYLE: Record<string, string> = { dyr: 'norwegianNature' }
// The name picker's source for a redefined culture's own mix.
const CULTURE_SOURCE = 'culture'

const TIER_LABEL = { city: 'City', town: 'Town', village: 'Village' } as const

const isMapEntry = (row: LibraryRow) => (row.data as { tool?: string } | null)?.tool === 'maps'

// Saved settings over today's defaults, so a map saved before a new dial existed still opens.
// A map saved before there were generator versions was made by version 1, and stays so.
const readEntry = (row: LibraryRow) => {
    const data = row.data as Partial<MapEntryData>
    return {
        config: { ...defaultMapConfig, generatorVersion: 1 as const, ...data.config },
        render: { ...defaultRenderOptions, ...data.render },
        places: Array.isArray(data.places) ? data.places : [],
        edits: data.edits && typeof data.edits === 'object' ? data.edits : {},
    }
}

const templateLabel = (t: TemplateName) => TEMPLATES.find((x) => x.value === t)?.label ?? t

const describe = (config: MapConfig) => {
    const template = templateLabel(config.template)
    return {
        description: `${template}, ${config.cellCount.toLocaleString('en')} cells, sea level ${config.seaLevel}. Seed ${
            config.seed
        }.`,
        tags: [template],
    }
}

type Step = 'land' | 'people'
type Snapshot = { config: MapConfig; render: RenderOptions }

type LandPreset = {
    label: string
    config: Pick<MapConfig, 'template' | 'seaLevel'>
    render: Pick<RenderOptions, 'temperatureBias' | 'moistureBias' | 'riverDensity'>
}
type PeoplePreset = {
    label: string
    render: Pick<RenderOptions, 'settlementCount' | 'stateCount' | 'regionCount' | 'poiCount'>
}

// Sea levels are tuned per template: the archipelago template is mostly
// water above 8, so its preset sits much lower than the others.
const LAND_PRESETS: LandPreset[] = [
    {
        label: 'Island chain',
        config: { template: 'archipelago', seaLevel: 6 },
        render: { temperatureBias: 2, moistureBias: 10, riverDensity: 6 },
    },
    {
        label: 'Frozen north',
        config: { template: 'continents', seaLevel: 16 },
        render: { temperatureBias: -13, moistureBias: 5, riverDensity: 8 },
    },
    {
        label: 'Desert kingdom',
        config: { template: 'pangea', seaLevel: 16 },
        render: { temperatureBias: 12, moistureBias: -25, riverDensity: 3 },
    },
    {
        label: 'Inland sea',
        config: { template: 'pangea', seaLevel: 22 },
        render: { temperatureBias: 3, moistureBias: 5, riverDensity: 10 },
    },
]

const PEOPLE_PRESETS: PeoplePreset[] = [
    { label: 'Busy coast', render: { settlementCount: 70, stateCount: 3, regionCount: 3, poiCount: 15 } },
    { label: 'Sparse frontier', render: { settlementCount: 15, stateCount: 1, regionCount: 4, poiCount: 25 } },
    { label: 'Warring kingdoms', render: { settlementCount: 45, stateCount: 8, regionCount: 5, poiCount: 15 } },
]

const matchesLand = (p: LandPreset, c: MapConfig, r: RenderOptions) =>
    p.config.template === c.template &&
    p.config.seaLevel === c.seaLevel &&
    p.render.temperatureBias === r.temperatureBias &&
    p.render.moistureBias === r.moistureBias &&
    p.render.riverDensity === r.riverDensity

const matchesPeople = (p: PeoplePreset, r: RenderOptions) =>
    (Object.keys(p.render) as (keyof PeoplePreset['render'])[]).every((k) => p.render[k] === r[k])

/** The switches in Layers, in the order the design lists them. */
const LAYERS: { key: keyof RenderOptions; label: string }[] = [
    { key: 'showCoastline', label: 'Coastline' },
    { key: 'showRivers', label: 'Rivers' },
    { key: 'showLakes', label: 'Lakes' },
    { key: 'showBiomes', label: 'Biomes' },
    { key: 'showRoads', label: 'Roads' },
    { key: 'showSettlements', label: 'Settlements' },
    { key: 'showStates', label: 'Kingdoms' },
    { key: 'showProvinces', label: 'Regions' },
    { key: 'showRegions', label: 'Cultures' },
    { key: 'showPois', label: 'Places of interest' },
    { key: 'showCellBorders', label: 'Cell borders' },
    { key: 'showHexGrid', label: 'Hex grid' },
]

const HISTORY = 20

// --- Layout -------------------------------------------------------------------

const PHONE = '(max-width: 767px)'

const Deck = styled.div.attrs({ 'data-color-scheme': 'dark' })`
    flex: 1 1 auto;
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--tm-deck-body);
    color: var(--tm-on-plum);
`

const MapArea = styled.div`
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
    background: #14233a;
    /* The settlement card sits below the Layers button */
    --map-card-top: 76px;

    /* The display card wraps taller here */
    @media (max-width: 1199px) {
        --map-card-top: 168px;
    }

    @media ${PHONE} {
        flex: 0 0 42%;
        --map-card-top: 84px;
    }
`

const Overlay = styled.div`
    position: absolute;
    z-index: 4;
`

const ScreenCard = styled(Display)`
    position: absolute;
    z-index: 4;
    top: 14px;
    left: 16px;
    max-width: min(820px, calc(100% - 200px));
    padding: 10px 12px 10px 16px;
    gap: 6px;
    box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.8), 0 0 0 1px var(--tm-deck-display-edge);

    @media ${PHONE} {
        left: 8px;
        right: 8px;
        top: 8px;
        max-width: none;
    }
`

// A confirmed map's row holds only the title and ···, so it never wraps: the
// menu opens from the button's right edge and would leave the screen if the
// button dropped to the start of a line of its own.
const ScreenRow = styled.div<{ $nowrap?: boolean }>`
    display: flex;
    align-items: center;
    flex-wrap: ${(p) => (p.$nowrap ? 'nowrap' : 'wrap')};
    gap: 8px 10px;
`

const ScreenTitle = styled.div`
    flex: 1 1 160px;
    min-width: 0;

    h1 {
        display: flex;
        align-items: baseline;
        gap: 8px;
        margin: 0;
        font: 700 18px / 1.2 var(--tm-font);
        color: var(--tm-deck-selected);
    }
    /* A long map name is cut short, keeping its key in view */
    h1 > span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    p {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    p {
        margin: 2px 0 0;
        font-size: 14px;
        color: var(--tm-on-plum-muted);
    }
`

// The map's key beside its name (board 23), linking to its library entry.
const KeyLink = styled(Link)`
    flex: none;
    font: 700 15px / 1.2 var(--tm-font);
    color: var(--tm-deck-sky);
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }
    &:focus-visible {
        outline: 2px solid var(--tm-deck-sky);
        outline-offset: 2px;
        border-radius: 2px;
    }
`

const Caption = styled.p`
    margin: 0;
    font-size: 14px;
    color: var(--tm-on-plum-muted);
`

const ActionPad = styled(Pad)`
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 0 16px;
    white-space: nowrap;
`

const IconPad = styled(Pad)`
    width: 44px;
    padding: 0;
    display: grid;
    place-items: center;
`

const NameForm = styled.form`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;

    input {
        flex: 1 1 200px;
        min-width: 0;
        min-height: 44px;
        padding: 0 12px;
        border: 0;
        border-radius: 8px;
        background: var(--tm-deck-well);
        box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.8), 0 0 0 1px var(--tm-deck-display-edge);
        color: var(--tm-on-plum);
        font: 500 16px / 1 var(--tm-font);
    }
    input:focus-visible {
        outline: 2px solid var(--tm-key);
    }
`

const TopRight = styled(Overlay)`
    top: 14px;
    right: 16px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;

    @media ${PHONE} {
        display: none;
    }
`

const TopButtons = styled.div`
    display: flex;
    gap: 8px;
`

const Popover = styled.div`
    width: 260px;
    max-height: min(480px, calc(100vh - 260px));
    overflow-y: auto;
    padding: 6px 4px;
    border-radius: 12px;
    background: var(--tm-deck-display);
    box-shadow: 0 16px 40px -12px rgba(0, 0, 0, 0.9), 0 0 0 1px var(--tm-deck-display-edge);
`

const SwitchRow = styled.label`
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 0 12px;
    border-radius: 8px;
    font: 700 15px / 1.2 var(--tm-font);
    cursor: pointer;

    &:hover {
        background: var(--tm-deck-row-lit);
    }
    span {
        flex: 1;
    }
    /* A switch: a track with a knob that slides over when it's on */
    input {
        appearance: none;
        position: relative;
        flex: none;
        width: 40px;
        height: 24px;
        margin: 0;
        border-radius: 12px;
        background: var(--tm-deck-well);
        box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.8), 0 0 0 1px var(--tm-deck-display-edge);
        cursor: pointer;
        transition: background 0.15s;
    }
    input::after {
        content: '';
        position: absolute;
        top: 3px;
        left: 3px;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: var(--tm-on-plum-muted);
        transition: transform 0.15s;
    }
    input:checked {
        background: var(--tm-deck-selected);
    }
    input:checked::after {
        background: var(--tm-deck-well);
        transform: translateX(16px);
    }
    input:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
        input,
        input::after {
            transition: none;
        }
    }
`

// Lighter than the label beside it, on a lit pad as well as a dark one.
const Muted = styled.span`
    font-weight: 400;
    opacity: 0.72;
`

const Hint = styled(Overlay)`
    left: 16px;
    bottom: 16px;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 100px);
    padding: 10px 14px;
    border-radius: 10px;
    background: var(--tm-deck-display);
    box-shadow: 0 0 0 1px var(--tm-deck-display-edge);
    font-size: 14px;
    color: var(--tm-on-plum-muted);

    @media ${PHONE} {
        display: none;
    }
`

// Opens rightward from the ··· button: the card sits in the map's top left,
// so a short title leaves too little room to its left. On phones the button
// is at the screen's right edge, so there it opens leftward.
const Menu = styled(Popover)`
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    width: 240px;
    z-index: 6;

    @media ${PHONE} {
        left: auto;
        right: 0;
    }

    button {
        display: block;
        width: 100%;
        min-height: 44px;
        padding: 0 12px;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: var(--tm-on-plum);
        font: 700 15px / 1.2 var(--tm-font);
        text-align: left;
        cursor: pointer;
    }
    button:hover {
        background: var(--tm-deck-row-lit);
    }
    button:focus-visible {
        outline: 2px solid var(--tm-key);
    }
`

const Bottom = styled.section`
    position: relative;
    flex: none;
    display: flex;
    align-items: flex-start;
    gap: 20px 32px;
    padding: 14px 20px 18px;
    background: linear-gradient(180deg, var(--tm-deck-body-top), var(--tm-deck-body));
    box-shadow: inset 0 1px 0 var(--tm-deck-display-edge);
    overflow-x: auto;

    @media (max-width: 1199px) {
        flex-wrap: wrap;
    }
`

const Group = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
`

const StepRow = styled.div`
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 12px;
    background: var(--tm-deck-well);
    box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.7);
`

const StepPad = styled(Pad)`
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 0 16px;

    @media ${PHONE} {
        flex: 1;
        justify-content: center;
    }
`

const StepNumber = styled.span`
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 1.5px solid currentColor;
    font-size: 13px;
`

const PresetGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(2, auto);
    gap: 8px;
    justify-content: start;

    @media ${PHONE} {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
`

const Shape = styled.div`
    display: grid;
    grid-template-columns: repeat(3, minmax(140px, 1fr));
    gap: 4px 24px;

    @media ${PHONE} {
        grid-template-columns: minmax(0, 1fr);
    }
`

/*
 * A slider that moves freely while it's dragged and changes the map only
 * once it's let go, or, from the keyboard, once the keys rest for a moment:
 * each change can mean generating the whole map again, which takes too long
 * to do on every step of a drag.
 */
const SETTLE_MS = 350

const Fader = ({ value, onChange, ...props }: React.ComponentProps<typeof DeckFader>) => {
    const [draft, setDraft] = useState<number | null>(null)
    const pending = useRef<number | null>(null)
    const held = useRef(false)
    const timer = useRef<number | undefined>(undefined)
    const onChangeRef = useRef(onChange)
    onChangeRef.current = onChange

    const commit = () => {
        window.clearTimeout(timer.current)
        const next = pending.current
        pending.current = null
        if (next === null) return
        // Let the slider show where it stopped before the map is worked out.
        requestAnimationFrame(() =>
            window.setTimeout(() => {
                onChangeRef.current(next)
                if (pending.current === null) setDraft(null)
            })
        )
    }

    // A change still waiting when the slider goes away (its popover closed) is kept.
    useEffect(
        () => () => {
            window.clearTimeout(timer.current)
            if (pending.current !== null) onChangeRef.current(pending.current)
        },
        []
    )

    return (
        <div
            style={{ display: 'contents' }}
            onPointerDown={() => {
                held.current = true
                const release = () => {
                    held.current = false
                    window.removeEventListener('pointerup', release)
                    window.removeEventListener('pointercancel', release)
                    commit()
                }
                window.addEventListener('pointerup', release)
                window.addEventListener('pointercancel', release)
            }}
        >
            <DeckFader
                {...props}
                value={draft ?? value}
                onChange={(next) => {
                    pending.current = next
                    setDraft(next)
                    window.clearTimeout(timer.current)
                    if (!held.current) timer.current = window.setTimeout(commit, SETTLE_MS)
                }}
            />
        </div>
    )
}

const FineTuneButton = styled(Pad)`
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    margin-left: auto;
    align-self: center;
    white-space: nowrap;
`

const FineTune = styled(Popover)`
    position: absolute;
    right: 20px;
    bottom: calc(100% + 8px);
    width: 380px;
    max-width: calc(100vw - 40px);
    max-height: min(560px, calc(100vh - 320px));
    padding: 14px 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    z-index: 6;

    @media ${PHONE} {
        position: static;
        width: auto;
        max-height: none;
        box-shadow: 0 0 0 1px var(--tm-deck-display-edge);
    }
`

const TemplateRow = styled.div`
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
`

const SeedRow = styled.label`
    display: flex;
    align-items: center;
    gap: 10px;
    font: 700 15px / 1.2 var(--tm-font);

    input {
        flex: 1;
        min-width: 0;
        min-height: 44px;
        padding: 0 12px;
        border: 0;
        border-radius: 8px;
        background: var(--tm-deck-well);
        box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.8), 0 0 0 1px var(--tm-deck-display-edge);
        color: var(--tm-on-plum);
        font: 500 16px / 1 var(--tm-font);
        font-variant-numeric: tabular-nums;
    }
`

// Phone: the settings sheet under the map.
const Sheet = styled.section`
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px 12px 16px;
    background: linear-gradient(180deg, var(--tm-deck-body-top), var(--tm-deck-body));
    box-shadow: inset 0 1px 0 var(--tm-deck-display-edge);
`

const Tabs = styled.div`
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
    padding: 4px;
    border-radius: 12px;
    background: var(--tm-deck-well);
    box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.7);
`

// Always in reach at the foot of the sheet while the settings scroll.
const StickyAction = styled(ActionPad)`
    position: sticky;
    bottom: 0;
    z-index: 1;
    justify-content: center;
    flex: none;
`

const PhoneLayers = styled.div`
    display: flex;
    flex-direction: column;
`

// --- Page ---------------------------------------------------------------------

export const FantasyMap = () => {
    const phone = useMediaQuery(PHONE)
    const [config, setConfig] = useState<MapConfig>(defaultMapConfig)
    const [renderOptions, setRenderOptions] = useState<RenderOptions>(() => ({
        ...defaultRenderOptions,
        peopleSeed: randomSeed(),
    }))
    const [step, setStep] = useState<Step>('land')
    const [confirmed, setConfirmed] = useState(false)
    const [history, setHistory] = useState<Snapshot[]>([])
    const [layersOpen, setLayersOpen] = useState(false)
    const [fineTuneOpen, setFineTuneOpen] = useState(false)
    const [menuOpen, setMenuOpen] = useState(false)
    const [phoneTab, setPhoneTab] = useState<'presets' | 'shape' | 'layers'>('shape')
    // Naming the map as it's confirmed, or renaming it later.
    const [mapName, setMapName] = useState<string | null>(null)
    const [savingMap, setSavingMap] = useState(false)
    const [mapError, setMapError] = useState<string | null>(null)
    const [counts, setCounts] = useState({ total: 0, named: 0 })
    const [searchParams, setSearchParams] = useSearchParams()
    const library = useLibrary()
    const [entryId, setEntryId] = useState<string | null>(null)
    const [openError, setOpenError] = useState<string | null>(null)
    const { user } = useAuth()
    const { campaign } = useCampaign()
    const signedIn = !!user
    // Settlements named in the library. Kept with the map.
    const [places, setPlaces] = useState<PlaceRef[]>([])
    const [announce, setAnnounce] = useState('')
    const [edits, setEdits] = useState<MapEdits>({})
    const [area, setArea] = useState<AreaPanel>(null)
    const [contentsTab, setContentsTab] = useState<ContentsTab>('places')
    const [keepingKingdom, setKeepingKingdom] = useState(false)
    const [nextL, setNextL] = useState<number | null>(null)
    const nameInput = useRef<HTMLInputElement>(null)
    const menuRef = useRef<HTMLDivElement>(null)

    // The ··· menu closes on Escape (focus back on its button) or a click outside it.
    useEffect(() => {
        if (!menuOpen) return
        const onPointer = (e: PointerEvent) => {
            if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return
            setMenuOpen(false)
            menuRef.current?.querySelector('button')?.focus()
        }
        document.addEventListener('pointerdown', onPointer)
        document.addEventListener('keydown', onKey)
        return () => {
            document.removeEventListener('pointerdown', onPointer)
            document.removeEventListener('keydown', onKey)
        }
    }, [menuOpen])

    // Kept settlements keep their names when a culture's naming style changes.
    const keptCells = useMemo(() => new Set(places.map((p) => p.cell)), [places])
    // Made in a worker: the land only regenerates when its dials change, people
    // and layers only from the stage that changed.
    const map = useGeneratedMap(config, renderOptions, edits, keptCells)
    const { model, layers } = map

    // /map/fantasy?open=M3 opens a saved map once the library has loaded.
    const openCode = searchParams.get('open')?.toUpperCase() ?? null
    const appliedCode = useRef<string | null>(null)
    useEffect(() => {
        if (!openCode || library.loading || appliedCode.current === openCode) return
        appliedCode.current = openCode
        const row = library.findByCode(openCode)
        if (row && isMapEntry(row)) {
            const saved = readEntry(row)
            setConfig(saved.config)
            setRenderOptions(saved.render)
            setPlaces(saved.places)
            setEdits(saved.edits)
            setArea(null)
            setEntryId(row.id)
            setConfirmed(true)
            setStep('people')
            setHistory([])
            setOpenError(null)
        } else {
            setOpenError(`There's no saved map ${openCode} in this campaign.`)
        }
    }, [openCode, library.loading, library.findByCode])

    const entry = entryId ? library.entries.find((e) => e.id === entryId) ?? null : null

    // Opening the name field was a deliberate click, so move focus into it.
    const namingMap = mapName !== null
    useEffect(() => {
        if (namingMap) nameInput.current?.focus()
    }, [namingMap])

    // --- Drafting -----------------------------------------------------------------

    const remember = () => setHistory((h) => [{ config, render: renderOptions }, ...h].slice(0, HISTORY))

    const generate = useCallback(() => {
        setHistory((h) => [{ config, render: renderOptions }, ...h].slice(0, HISTORY))
        if (step === 'land') setConfig((c) => ({ ...c, seed: randomSeed() }))
        else setRenderOptions((r) => ({ ...r, peopleSeed: randomSeed() }))
        setAnnounce(step === 'land' ? 'New land' : 'New settlements')
    }, [config, renderOptions, step])

    const previous = () => {
        const [last, ...rest] = history
        if (!last) return
        setConfig(last.config)
        setRenderOptions(last.render)
        setHistory(rest)
        setAnnounce('Previous map')
    }

    const setDial = <K extends keyof MapConfig>(key: K, value: MapConfig[K]) =>
        setConfig((c) => ({ ...c, [key]: value }))
    const setRender = <K extends keyof RenderOptions>(key: K, value: RenderOptions[K]) =>
        setRenderOptions((r) => ({ ...r, [key]: value }))

    const applyLand = (p: LandPreset) => {
        remember()
        setConfig((c) => ({ ...c, ...p.config }))
        setRenderOptions((r) => ({ ...r, ...p.render }))
    }
    const applyPeople = (p: PeoplePreset) => {
        remember()
        setRenderOptions((r) => ({ ...r, ...p.render }))
    }

    // Space draws a new draft, except while typing or on a control.
    const shortcut = useRef(generate)
    shortcut.current = generate
    useEffect(() => {
        if (confirmed) return
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== ' ' || e.metaKey || e.ctrlKey || e.altKey || isFieldKey(e.target)) return
            if ((e.target as HTMLElement | null)?.closest('button, a, summary, [role="dialog"], [role="slider"]'))
                return
            e.preventDefault()
            shortcut.current()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [confirmed])

    const confirmStep = () => {
        if (step === 'land') {
            setStep('people')
            setAnnounce('Land locked. Now the people.')
            return
        }
        if (signedIn) setMapName(entry?.name ?? 'New map')
        else {
            setConfirmed(true)
            setAnnounce('Map confirmed')
        }
    }

    // --- Saving -------------------------------------------------------------------

    // Keep the address pointing at the open map, so a reload or a shared link brings it back.
    const showInAddress = (row: LibraryRow) => setSearchParams({ open: keyCode(toKeyedEntry(row)) }, { replace: true })

    const saveMap = async (e: React.FormEvent) => {
        e.preventDefault()
        const name = (mapName ?? '').trim().slice(0, 80)
        if (!name) return
        setSavingMap(true)
        setMapError(null)
        try {
            if (entry && confirmed) {
                // Renaming a confirmed map.
                await library.update(entry.id, { name })
                setAnnounce(`Renamed to ${name}`)
            } else {
                const data: MapEntryData = { tool: 'maps', config, render: renderOptions, places, edits }
                const row = await library.add({
                    category: 'M',
                    name,
                    ...describe(config),
                    data: data as unknown as Json,
                })
                setEntryId(row.id)
                showInAddress(row)
                setConfirmed(true)
                setAnnounce(`Saved as ${keyAccessibleName(toKeyedEntry(row))}`)
            }
            setMapName(null)
        } catch (err) {
            setMapError(`Couldn't save the map: ${(err as Error).message}`)
        } finally {
            setSavingMap(false)
        }
    }

    const newDraftFrom = (keepLand: boolean) => {
        setMenuOpen(false)
        setEntryId(null)
        setPlaces([])
        setEdits({})
        setArea(null)
        setConfirmed(false)
        setHistory([])
        setStep(keepLand ? 'people' : 'land')
        if (!keepLand) {
            setConfig({ ...defaultMapConfig, seed: randomSeed() })
            setRenderOptions({ ...defaultRenderOptions, peopleSeed: randomSeed() })
        }
        setSearchParams({}, { replace: true })
        setAnnounce(keepLand ? 'A new draft with the same land' : 'A new map')
    }

    // --- Naming places --------------------------------------------------------------

    // The names the map shows, straight from the library, so renaming L10 there renames it here.
    const placeNames: PlaceNames = useMemo(() => {
        const names: PlaceNames = new Map()
        for (const ref of places) {
            const row = library.entries.find((e) => e.id === ref.entry)
            if (row) names.set(placeKey(ref.cell, ref.generated), toKeyedEntry(row))
        }
        return names
    }, [places, library.entries])

    const [naming, setNaming] = useState<PlaceToName | null>(null)
    const [chosen, setChosen] = useState<{ name: string; style: string | null }>({ name: '', style: null })
    const [nextNumber, setNextNumber] = useState<number | null>(null)
    const [namingError, setNamingError] = useState<string | null>(null)
    const [savingPlace, setSavingPlace] = useState(false)

    const startNaming = (place: PlaceToName) => {
        setNaming(place)
        setChosen({ name: place.name, style: null })
        setNamingError(null)
        setNextNumber(null)
        if (!campaign) setNextNumber(1)
        else nextKeyNumber(campaign.id, 'L').then(setNextNumber, () => setNextNumber(null))
    }

    const savePlace = async () => {
        if (!naming) return
        const name = chosen.name.trim()
        if (!name) return
        setSavingPlace(true)
        setNamingError(null)
        try {
            const tier = TIER_LABEL[naming.tier]
            const culture = chosen.style === CULTURE_SOURCE ? pickerCulture(naming.cell) : null
            const styleLabel = culture ? culture.name : chosen.style ? PLACES[chosen.style]?.label : null
            const data: PlaceEntryData = {
                tool: 'names',
                kind: 'places',
                style: culture ? culture.basis[0]?.style ?? null : chosen.style,
                map: { entry: entry?.id ?? null, cell: naming.cell },
            }
            const row = await library.add({
                category: 'L',
                name,
                description: entry
                    ? `${tier} on ${entry.name} (${keyCode(toKeyedEntry(entry))}).`
                    : `${tier} on a map.`,
                tags: [tier, ...(styleLabel ? [styleLabel] : [])],
                data: data as unknown as Json,
            })
            const next = [
                ...places.filter((p) => p.cell !== naming.cell),
                { cell: naming.cell, generated: naming.name, entry: row.id },
            ]
            setPlaces(next)
            if (entry) {
                await library.update(entry.id, {
                    data: { ...(entry.data as object), places: next } as unknown as Json,
                })
            }
            setAnnounce(`Kept as ${keyAccessibleName(toKeyedEntry(row))}`)
            setNaming(null)
        } catch (err) {
            setNamingError(`Couldn't keep the place: ${(err as Error).message}`)
        } finally {
            setSavingPlace(false)
        }
    }

    const onSettlementCount = useCallback((c: { total: number; named: number }) => setCounts(c), [])

    // --- Kingdoms, regions and cultures ------------------------------------------------

    const { politics, provinces, settlements } = layers

    const entryById = (id: string | null) => (id ? library.entries.find((e) => e.id === id) ?? null : null)

    // A kept kingdom shows its library name, so renaming it there renames it here.
    const kingdomNames = useMemo(() => {
        const names = new Map<number, string>()
        for (const k of politics.kingdoms) {
            const row = k.entry ? library.entries.find((e) => e.id === k.entry) : null
            names.set(k.id, row?.name ?? k.name)
        }
        return names
    }, [politics, library.entries])
    const kingdomName = (id: number) => kingdomNames.get(id) ?? 'Unclaimed'

    const placeName = (cell: number, generated: string) => placeNames.get(placeKey(cell, generated))?.name ?? generated

    // Every change is saved with the map straight away, once it's in the library.
    const changeEdits = (change: (e: MapEdits) => MapEdits) => {
        const next = change(edits)
        setEdits(next)
        if (entry && confirmed) {
            library
                .update(entry.id, { data: { ...(entry.data as object), places, edits: next } as unknown as Json })
                .catch((err: Error) => setMapError(`Couldn't save the change: ${err.message}`))
        }
    }

    const editKingdom = (id: number, patch: Partial<NonNullable<MapEdits['kingdoms']>[string]>) =>
        changeEdits((e) => ({ ...e, kingdoms: { ...e.kingdoms, [id]: { ...e.kingdoms?.[id], ...patch } } }))

    const moveProvinces = (e: MapEdits, ids: number[], kingdom: number): MapEdits => ({
        ...e,
        provinces: { ...e.provinces, ...Object.fromEntries(ids.map((p) => [p, { kingdom }])) },
    })

    const renameKingdom = (id: number, name: string) => {
        editKingdom(id, { name })
        const row = entryById(politics.byId.get(id)?.entry ?? null)
        if (row) library.update(row.id, { name }).catch(() => undefined)
        setAnnounce(`Named ${name}`)
    }

    const keepKingdom = async (id: number) => {
        const k = politics.byId.get(id)
        if (!k || !entry) return
        setKeepingKingdom(true)
        try {
            const name = kingdomName(id)
            const data: KingdomEntryData = { tool: 'maps', kind: 'kingdom', map: { entry: entry.id, kingdom: id } }
            const row = await library.add({
                category: 'L',
                name,
                description: `Kingdom on ${entry.name} (${keyCode(toKeyedEntry(entry))}).`,
                tags: ['Kingdom'],
                data: data as unknown as Json,
            })
            editKingdom(id, { entry: row.id, name })
            setAnnounce(`Kept as ${keyAccessibleName(toKeyedEntry(row))}`)
        } catch (err) {
            setMapError(`Couldn't keep the kingdom: ${(err as Error).message}`)
        } finally {
            setKeepingKingdom(false)
        }
    }

    const mergeKingdoms = (into: number, other: number) => {
        const otherName = kingdomName(other)
        const moving = provinces.provinces.filter((p) => politics.provinceKingdom[p.id] === other).map((p) => p.id)
        changeEdits((e) => moveProvinces(e, moving, into))
        setArea({ kind: 'kingdom', id: into })
        setAnnounce(`${otherName} joined ${kingdomName(into)}`)
    }

    const newKingdom = (e: MapEdits, name: string, style: NamingStyle, ids: number[]) => {
        const id = nextKingdomId(layers.states, e)
        const withKingdom = { ...e, kingdoms: { ...e.kingdoms, [id]: { name, created: { style } } } }
        return { id, edits: moveProvinces(withKingdom, ids, id) }
    }

    const splitKingdom = (from: number, ids: number[], name: string) => {
        const k = politics.byId.get(from)
        if (!k) return
        const made = newKingdom(edits, name, k.namingStyle, ids)
        changeEdits(() => made.edits)
        setArea({ kind: 'kingdom', id: made.id })
        setAnnounce(`Split ${kingdomName(from)}: ${name} is a new kingdom`)
    }

    const moveProvince = (id: number, to: number | typeof NEW_KINGDOM) => {
        const province = provinces.provinces[id]
        if (!province) return
        if (to === NEW_KINGDOM) {
            const basis =
                province.culture !== -1
                    ? politics.cultures[province.culture]?.basis ?? basisFromStyle(province.namingStyle)
                    : basisFromStyle(province.namingStyle)
            const name = nameIdeas(basis, 1, [province.name])[0] ?? `${province.name} realm`
            const made = newKingdom(edits, name, province.namingStyle, [id])
            changeEdits(() => made.edits)
            setAnnounce(`${province.name} is now the kingdom of ${name}`)
        } else {
            changeEdits((e) => moveProvinces(e, [id], to))
            setAnnounce(`${province.name} is now part of ${kingdomName(to)}`)
        }
    }

    const editCulture = (id: number, patch: Partial<CultureEdit>) =>
        changeEdits((e) => ({ ...e, cultures: { ...e.cultures, [id]: { ...e.cultures?.[id], ...patch } } }))

    // A new mix replaces any single style an older map saved.
    const redefineCulture = (id: number, basis: NameBasis | undefined) => {
        changeEdits((e) => {
            const rest: CultureEdit = { ...e.cultures?.[id] }
            delete rest.style
            delete rest.basis
            return { ...e, cultures: { ...e.cultures, [id]: basis ? { ...rest, basis } : rest } }
        })
        const name = politics.cultures[id]?.name ?? 'The culture'
        setAnnounce(basis ? `${name} now names its places from the new mix` : `${name} names its places as generated`)
    }

    // A click on the map picks a kingdom when Kingdoms is on, else a region when
    // Regions is on; a click on a marker or nothing closes the card.
    const onPickArea = (cell: number | null) => {
        if (!confirmed) return
        if (cell === null) {
            if (area && area.kind !== 'contents') setArea(null)
            return
        }
        setLayersOpen(false)
        if (renderOptions.showStates && politics.owner[cell] !== -1) {
            setArea({ kind: 'kingdom', id: politics.owner[cell] })
        } else if (renderOptions.showProvinces && provinces.owner[cell] !== -1) {
            setArea({ kind: 'province', id: provinces.owner[cell] })
        } else if (renderOptions.showRegions && layers.regions.owner[cell] !== -1) {
            setArea({ kind: 'culture', id: layers.regions.owner[cell] })
        } else setArea(null)
    }

    // A kingdom's card says which key keeping it will give.
    const kingdomOpen = area?.kind === 'kingdom' ? area.id : null
    useEffect(() => {
        if (kingdomOpen === null || !campaign) return
        nextKeyNumber(campaign.id, 'L').then(setNextL, () => setNextL(null))
    }, [kingdomOpen, campaign])

    // A card whose kingdom or region went away (merged, say) closes.
    useEffect(() => {
        if ((area?.kind === 'kingdom' || area?.kind === 'change') && !politics.byId.has(area.id)) setArea(null)
    }, [area, politics])

    // Escape closes the open card.
    useEffect(() => {
        if (!area) return
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isFieldKey(e.target)) setArea(null)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [area])

    // A settlement in a redefined culture is offered names in that culture's mix.
    const pickerCulture = (cell: number) => {
        const id = layers.regions.owner[cell]
        const culture = id !== -1 ? politics.cultures[id] : undefined
        return culture?.redefined ? { name: culture.name, basis: culture.basis } : null
    }

    // Otherwise, the style the map named it in.
    const styleForCell = (cell: number): NamingStyle =>
        resolveNamingStyle(
            cell,
            layers.states.owner,
            layers.states.states.map((st) => st.namingStyle),
            layers.regions.owner,
            layers.regions.regions.map((r) => r.namingStyle)
        )

    const canKeep = confirmed && signedIn && !!entry

    // --- Pieces ---------------------------------------------------------------------

    const landPreset = LAND_PRESETS.find((p) => matchesLand(p, config, renderOptions))
    const peoplePreset = PEOPLE_PRESETS.find((p) => matchesPeople(p, renderOptions))
    const hintFor = () => {
        if (renderOptions.showStates) return 'Kingdoms layer is on, so clicks pick kingdoms.'
        if (renderOptions.showProvinces) return 'Regions layer is on, so clicks pick regions.'
        if (renderOptions.showRegions) return 'Cultures layer is on, so clicks pick cultures.'
        if (!signedIn || !entry) return 'Sign in to save this map and keep its places.'
        const left = Math.max(0, counts.total - counts.named)
        return `Click any settlement to keep it or name it. ${left === 1 ? '1 is' : `${left} are`} still unnamed.`
    }
    const layersOn = LAYERS.filter((l) => renderOptions[l.key]).length
    const layersLabel = layersOn === LAYERS.length ? 'All on' : `${layersOn} of ${LAYERS.length}`
    const hint = hintFor()

    const title = entry?.name ?? 'New map'
    const subtitle = confirmed
        ? entry
            ? `${counts.named === 1 ? '1 place kept' : `${counts.named} places kept`}`
            : 'Not saved: sign in to keep it in your library'
        : step === 'land'
        ? `Draft · seed ${config.seed} · ${landPreset?.label ?? templateLabel(config.template)}`
        : 'Draft · land locked, people still changing'

    const caption =
        step === 'land'
            ? 'Using it keeps the coast, rivers and land. You can still change settlements, names and borders.'
            : 'Using it keeps the land and these settlements. You can still name every place.'

    const highlight: MapHighlight | null =
        area?.kind === 'kingdom' || area?.kind === 'change'
            ? { kind: 'kingdom', id: area.id }
            : area?.kind === 'province'
            ? { kind: 'province', id: area.id }
            : area?.kind === 'culture'
            ? { kind: 'culture', id: area.id }
            : null

    const mainCulture = (id: number) => {
        const sizes = new Map<number, number>()
        for (const p of politics.byId.get(id)?.provinces ?? []) {
            const c = provinces.provinces[p].culture
            if (c !== -1) sizes.set(c, (sizes.get(c) ?? 0) + provinces.provinces[p].size)
        }
        const top = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0]
        return top ? politics.cultures[top[0]] ?? null : null
    }
    const cultureOfKingdom = (id: number) => mainCulture(id)?.name ?? null
    // A kingdom's name ideas follow its main culture once that's redefined.
    const kingdomBasis = (id: number, style: NamingStyle) => {
        const culture = mainCulture(id)
        return culture?.redefined ? culture.basis : basisFromStyle(style)
    }

    const capitalName = (cell: number) => {
        const st = settlements.find((x) => x.cell === cell)
        return st ? placeName(st.cell, st.name) : 'a settlement'
    }

    const settlementsIn = (inside: (cell: number) => boolean) => settlements.filter((st) => inside(st.cell))
    const tierRank = { city: 0, town: 1, village: 2 } as const

    const kingdomList = politics.kingdoms.map((k) => ({
        id: k.id,
        name: kingdomName(k.id),
        regions: k.provinces.length,
    }))

    const panel = (() => {
        if (!confirmed || !area) return null
        const inline = phone
        if (area.kind === 'kingdom') {
            const k = politics.byId.get(area.id)
            if (!k) return null
            const inside = settlementsIn((cell) => politics.owner[cell] === k.id).sort(
                (a, b) => tierRank[a.tier] - tierRank[b.tier]
            )
            const kept = entryById(k.entry)
            return (
                <KingdomPanel
                    key={`k${k.id}`}
                    inline={inline}
                    name={kingdomName(k.id)}
                    basis={kingdomBasis(k.id, k.namingStyle)}
                    regionsCount={k.provinces.length}
                    cultureName={cultureOfKingdom(k.id)}
                    regionNames={k.provinces.map((p) => provinces.provinces[p].name)}
                    capital={String(k.capital?.cell ?? '')}
                    capitals={inside.map((st) => ({
                        value: String(st.cell),
                        label: `${placeName(st.cell, st.name)} · ${TIER_LABEL[st.tier].toLowerCase()}`,
                    }))}
                    ruler={k.ruler ?? ''}
                    rulers={library.entries
                        .filter((e) => e.category === 'N')
                        .map((e) => ({ value: e.id, label: `${keyCode(toKeyedEntry(e))} ${e.name}` }))}
                    kept={kept ? toKeyedEntry(kept) : null}
                    keepNote={
                        canKeep
                            ? `Kept kingdoms get a key${
                                  nextL ? ` (L${nextL})` : ''
                              } and stay as they are if the map changes.`
                            : 'Sign in and save the map to keep its kingdoms.'
                    }
                    keeping={canKeep ? keepingKingdom : null}
                    onRename={(name) => renameKingdom(k.id, name)}
                    onCapital={(cell) => editKingdom(k.id, { capital: cell })}
                    onRuler={(ruler) => editKingdom(k.id, { ruler: ruler ?? undefined })}
                    onKeep={() => keepKingdom(k.id)}
                    onChange={() => setArea({ kind: 'change', id: k.id })}
                    onClose={() => setArea(null)}
                />
            )
        }
        if (area.kind === 'change') {
            const k = politics.byId.get(area.id)
            if (!k) return null
            const neighbours = neighbouringKingdoms(model.graph, politics, k.id).map((id) => ({
                id,
                name: kingdomName(id),
                regions: politics.byId.get(id)?.provinces.length ?? 0,
            }))
            return (
                <ChangeKingdomPanel
                    key={`c${k.id}`}
                    inline={inline}
                    name={kingdomName(k.id)}
                    basis={kingdomBasis(k.id, k.namingStyle)}
                    regions={k.provinces.map((p) => ({
                        id: p,
                        name: provinces.provinces[p].name,
                        settlements: settlementsIn((cell) => provinces.owner[cell] === p).length,
                        capital: k.capital !== null && provinces.owner[k.capital.cell] === p,
                    }))}
                    neighbours={neighbours}
                    onMerge={(other) => mergeKingdoms(k.id, other)}
                    onSplit={(ids, name) => splitKingdom(k.id, ids, name)}
                    onCancel={() => setArea({ kind: 'kingdom', id: k.id })}
                />
            )
        }
        if (area.kind === 'province') {
            const p = provinces.provinces[area.id]
            if (!p) return null
            const inside = settlementsIn((cell) => provinces.owner[cell] === p.id)
            return (
                <RegionPanel
                    key={`p${p.id}`}
                    inline={inline}
                    name={p.name}
                    settlements={inside.map((st) => {
                        const kept = placeNames.get(placeKey(st.cell, st.name))
                        return kept ? <KeyedLink key={st.cell} entry={kept} dense /> : st.name
                    })}
                    kingdom={politics.provinceKingdom[p.id]}
                    kingdoms={kingdomList}
                    cultureName={p.culture !== -1 ? politics.cultures[p.culture]?.name ?? null : null}
                    onCulture={p.culture !== -1 ? () => setArea({ kind: 'culture', id: p.culture }) : undefined}
                    onMove={(to) => moveProvince(p.id, to)}
                    onClose={() => setArea(null)}
                />
            )
        }
        if (area.kind === 'culture') {
            const c = politics.cultures[area.id]
            if (!c) return null
            return (
                <CulturePanel
                    key={`u${c.id}`}
                    inline={inline}
                    name={c.name}
                    regionNames={c.provinces.map((p) => provinces.provinces[p].name)}
                    unkeptPlaces={
                        settlements.filter((st) => layers.regions.owner[st.cell] === c.id && !keptCells.has(st.cell))
                            .length
                    }
                    basis={c.basis}
                    redefined={c.redefined}
                    generatedStyle={basisFromStyle(c.baseStyle)[0].style}
                    about={c.about}
                    onName={(name) => {
                        editCulture(c.id, { name })
                        setAnnounce(`Named ${name}`)
                    }}
                    onBasis={(basis) => redefineCulture(c.id, basis)}
                    onReset={() => redefineCulture(c.id, undefined)}
                    onAbout={(about) => editCulture(c.id, { about: about || undefined })}
                    onClose={() => setArea(null)}
                />
            )
        }
        return (
            <ContentsPanel
                inline={inline}
                tab={contentsTab}
                onTab={setContentsTab}
                places={settlements.map((st) => ({
                    cell: st.cell,
                    name: st.name,
                    detail: `${TIER_LABEL[st.tier]}${
                        politics.owner[st.cell] !== -1 ? ` · ${kingdomName(politics.owner[st.cell])}` : ''
                    }`,
                    kept: placeNames.get(placeKey(st.cell, st.name)) ?? null,
                }))}
                kingdoms={politics.kingdoms.map((k) => {
                    const kept = entryById(k.entry)
                    return {
                        id: k.id,
                        name: kingdomName(k.id),
                        detail: `${k.provinces.length === 1 ? '1 region' : `${k.provinces.length} regions`}${
                            k.capital ? ` · capital ${capitalName(k.capital.cell)}` : ''
                        }`,
                        kept: kept ? toKeyedEntry(kept) : null,
                    }
                })}
                regions={provinces.provinces.map((p) => ({
                    id: p.id,
                    name: p.name,
                    detail:
                        politics.provinceKingdom[p.id] !== -1
                            ? `Part of ${kingdomName(politics.provinceKingdom[p.id])}`
                            : 'No kingdom',
                }))}
                cultures={politics.cultures.map((c) => ({
                    id: c.id,
                    name: c.name,
                    named: c.named,
                    basis: c.basis,
                    regions: c.provinces.length,
                    about: c.about,
                }))}
                canKeep={canKeep}
                onPlace={(cell) => {
                    const st = settlements.find((x) => x.cell === cell)
                    if (!st) return
                    setArea(null)
                    startNaming({ cell, tier: st.tier, name: st.name, style: styleForCell(cell) })
                }}
                onKingdom={(id) => {
                    setRender('showStates', true)
                    setArea({ kind: 'kingdom', id })
                }}
                onRegion={(id) => {
                    setRender('showProvinces', true)
                    setArea({ kind: 'province', id })
                }}
                onCulture={(id) => {
                    setRender('showRegions', true)
                    setArea({ kind: 'culture', id })
                }}
                onClose={() => setArea(null)}
            />
        )
    })()

    const toName =
        settlements.filter((st) => !keptCells.has(st.cell)).length +
        politics.kingdoms.filter((k) => !k.entry).length +
        politics.cultures.filter((c) => !c.named).length

    const layersList = (
        <>
            {LAYERS.map((l) => (
                <SwitchRow key={l.key}>
                    <span>{l.label}</span>
                    <input
                        type="checkbox"
                        role="switch"
                        checked={renderOptions[l.key] as boolean}
                        onChange={(e) => setRender(l.key, e.target.checked as never)}
                    />
                </SwitchRow>
            ))}
        </>
    )

    const stepPads = (
        <RadioPads<Step>
            label="Step"
            value={step}
            options={['land', 'people']}
            onChange={(s) => {
                setStep(s)
                setFineTuneOpen(false)
            }}
            container={StepRow}
            renderPad={(s, { ref, ...props }) => (
                <StepPad key={s} ref={ref} {...props}>
                    <StepNumber aria-hidden>{s === 'land' ? 1 : 2}</StepNumber>
                    {s === 'land' ? 'Land' : 'People'}
                    {s === 'land' && step === 'people' && <Lock size={14} aria-label="locked" />}
                </StepPad>
            )}
        />
    )

    const presetPads =
        step === 'land' ? (
            <PresetGrid role="group" aria-label="Presets">
                {LAND_PRESETS.map((p) => (
                    <Pad
                        key={p.label}
                        $lit={p === landPreset}
                        aria-pressed={p === landPreset}
                        onClick={() => applyLand(p)}
                    >
                        {p.label}
                    </Pad>
                ))}
            </PresetGrid>
        ) : (
            <PresetGrid role="group" aria-label="Presets">
                {PEOPLE_PRESETS.map((p) => (
                    <Pad
                        key={p.label}
                        $lit={p === peoplePreset}
                        aria-pressed={p === peoplePreset}
                        onClick={() => applyPeople(p)}
                    >
                        {p.label}
                    </Pad>
                ))}
            </PresetGrid>
        )

    const shapeFaders =
        step === 'land' ? (
            <>
                <Fader
                    id="map-sea"
                    label="Sea level"
                    from="Land"
                    to="Islands"
                    min={0}
                    max={60}
                    step={1}
                    value={config.seaLevel}
                    onChange={(v) => setDial('seaLevel', v)}
                />
                <Fader
                    id="map-temperature"
                    label="Temperature"
                    from="Frozen"
                    to="Scorching"
                    min={-15}
                    max={15}
                    step={1}
                    value={renderOptions.temperatureBias}
                    onChange={(v) => setRender('temperatureBias', v)}
                />
                <Fader
                    id="map-rivers"
                    label="Rivers"
                    from="Dry"
                    to="Many"
                    min={1}
                    max={30}
                    step={1}
                    value={renderOptions.riverDensity}
                    onChange={(v) => setRender('riverDensity', v)}
                />
            </>
        ) : (
            <>
                <Fader
                    id="map-settlements"
                    label="Settlements"
                    from="Few"
                    to="Crowded"
                    min={5}
                    max={150}
                    step={1}
                    value={renderOptions.settlementCount}
                    onChange={(v) => setRender('settlementCount', v)}
                />
                <Fader
                    id="map-kingdoms"
                    label="Kingdoms"
                    from="One realm"
                    to="Many"
                    min={1}
                    max={12}
                    step={1}
                    value={renderOptions.stateCount}
                    onChange={(v) => setRender('stateCount', v)}
                />
                <Fader
                    id="map-cultures"
                    label="Cultures"
                    from="One people"
                    to="Many"
                    min={1}
                    max={12}
                    step={1}
                    value={renderOptions.regionCount}
                    onChange={(v) => setRender('regionCount', v)}
                />
            </>
        )

    const fineTuneCount = step === 'land' ? 6 : 1
    const fineTune =
        step === 'land' ? (
            <>
                <WellLabel id="ft-shape">Shape of the land</WellLabel>
                <RadioPads<TemplateName>
                    label="Shape of the land"
                    value={config.template}
                    options={TEMPLATES.map((t) => t.value)}
                    onChange={(t) => setDial('template', t)}
                    container={TemplateRow}
                    renderPad={(t, { ref, ...props }) => (
                        <Pad key={t} ref={ref} {...props}>
                            {templateLabel(t)}
                        </Pad>
                    )}
                />
                <Fader
                    id="map-moisture"
                    label="Moisture"
                    from="Desert"
                    to="Rainforest"
                    min={-30}
                    max={30}
                    step={1}
                    value={renderOptions.moistureBias}
                    onChange={(v) => setRender('moistureBias', v)}
                />
                <Fader
                    id="map-smoothing"
                    label="Coastline"
                    from="Jagged"
                    to="Smooth"
                    min={0}
                    max={3}
                    step={1}
                    value={renderOptions.coastlineSmoothing}
                    onChange={(v) => setRender('coastlineSmoothing', v)}
                />
                <Fader
                    id="map-cells"
                    label="Detail"
                    caption="More cells draw finer coasts but take longer."
                    from="Coarse"
                    to="Fine"
                    min={500}
                    max={50000}
                    step={500}
                    value={config.cellCount}
                    onChange={(v) => setDial('cellCount', v)}
                />
                <Fader
                    id="map-relax"
                    label="Evenness"
                    caption="Relaxation passes make the cells more even."
                    from="Rough"
                    to="Even"
                    min={0}
                    max={6}
                    step={1}
                    value={config.relaxIterations}
                    onChange={(v) => setDial('relaxIterations', v)}
                />
                <SeedRow>
                    Seed
                    <input
                        inputMode="numeric"
                        value={config.seed}
                        onChange={(e) => {
                            const seed = Number(e.target.value.replace(/\D/g, ''))
                            if (Number.isFinite(seed)) setDial('seed', seed)
                        }}
                    />
                </SeedRow>
                <TextButton
                    onClick={() => {
                        setConfig((c) => ({ ...defaultMapConfig, seed: c.seed, generatorVersion: c.generatorVersion }))
                        setRenderOptions((r) => ({ ...defaultRenderOptions, peopleSeed: r.peopleSeed }))
                    }}
                    style={{ alignSelf: 'flex-start' }}
                >
                    Reset the dials
                </TextButton>
            </>
        ) : (
            <Fader
                id="map-pois"
                label="Places of interest"
                caption="Dungeons, ruins, shrines, camps and landmarks."
                from="Few"
                to="Many"
                min={1}
                max={40}
                step={1}
                value={renderOptions.poiCount}
                onChange={(v) => setRender('poiCount', v)}
            />
        )

    const nameForm = mapName !== null && (
        <NameForm onSubmit={saveMap}>
            <input
                ref={nameInput}
                aria-label="Name for this map"
                value={mapName}
                maxLength={80}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setMapName(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setMapName(null)}
            />
            <Pad $lit disabled={!mapName.trim() || savingMap} onClick={() => nameInput.current?.form?.requestSubmit()}>
                {savingMap ? 'Saving…' : confirmed ? 'Rename' : 'Save map'}
            </Pad>
            <TextButton onClick={() => setMapName(null)}>Cancel</TextButton>
        </NameForm>
    )

    const draftButtons = (
        <>
            <ActionPad onClick={previous} disabled={history.length === 0} aria-label="Previous map">
                <ChevronLeft size={18} aria-hidden />
                {!phone && 'Previous'}
            </ActionPad>
            <ActionPad onClick={generate} aria-keyshortcuts="Space">
                <RefreshCw size={16} aria-hidden />
                {!phone && (step === 'land' ? 'Generate' : 'New settlements')}
                {phone && <span className="ds-sr-only">{step === 'land' ? 'Generate' : 'New settlements'}</span>}
                {!phone && <Kbd aria-hidden>Space</Kbd>}
            </ActionPad>
            {!phone && (
                <ActionPad $lit onClick={confirmStep}>
                    <Check size={18} aria-hidden />
                    Use this map
                </ActionPad>
            )}
        </>
    )

    const confirmedButtons = (
        <div ref={menuRef} style={{ position: 'relative' }}>
            <IconPad
                aria-label="More for this map"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((v) => !v)}
            >
                <MoreHorizontal size={18} aria-hidden />
            </IconPad>
            {menuOpen && (
                <Menu role="menu">
                    {entry && (
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                setMenuOpen(false)
                                setMapName(entry.name)
                            }}
                        >
                            Rename
                        </button>
                    )}
                    <button type="button" role="menuitem" onClick={() => newDraftFrom(true)}>
                        New draft with this land
                    </button>
                    <button type="button" role="menuitem" onClick={() => newDraftFrom(false)}>
                        Start a new map
                    </button>
                </Menu>
            )}
        </div>
    )

    const screen = (
        <ScreenCard>
            <ScreenRow $nowrap={confirmed && mapName === null}>
                <ScreenTitle>
                    <h1>
                        <span title={title}>{title}</span>
                        {confirmed && entry && (
                            <KeyLink
                                to={toKeyedEntry(entry).to}
                                aria-label={`${keyAccessibleName(toKeyedEntry(entry))}, open in the library`}
                            >
                                {keyCode(toKeyedEntry(entry))}
                            </KeyLink>
                        )}
                    </h1>
                    <p>{subtitle}</p>
                </ScreenTitle>
                {mapName === null && (confirmed ? confirmedButtons : draftButtons)}
            </ScreenRow>
            {nameForm}
            {!confirmed && mapName === null && !phone && <Caption>{caption}</Caption>}
            {mapError && (
                <DisplayNotice $tone="error" role="alert" style={{ margin: 0 }}>
                    <div>{mapError}</div>
                </DisplayNotice>
            )}
            {openError && (
                <DisplayNotice $tone="error" style={{ margin: 0 }}>
                    <div>{openError}</div>
                </DisplayNotice>
            )}
        </ScreenCard>
    )

    const namingPanel = naming && (
        <ToolPanel
            title="Keep this place"
            eyebrow={`Map · ${TIER_LABEL[naming.tier]}`}
            onClose={() => setNaming(null)}
            fallbackFocus={() => document.querySelector<HTMLElement>('#map-marker-card a')}
            footer={
                <>
                    {namingError && <Notice tone="error">{namingError}</Notice>}
                    <SavesAs
                        code={nextNumber ? `L${nextNumber}` : null}
                        name={chosen.name}
                        empty="Pick or type a name to keep it as a location."
                    />
                    <PanelActions>
                        <Button type="button" onClick={savePlace} disabled={!chosen.name.trim() || savingPlace}>
                            {savingPlace ? 'Keeping…' : 'Keep this place'}
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => setNaming(null)}>
                            Cancel
                        </Button>
                    </PanelActions>
                </>
            }
        >
            <NamePicker
                key={`${naming.cell}:${naming.name}`}
                current={naming.name}
                initialStyle={PICKER_STYLE[naming.style] ?? naming.style}
                culture={pickerCulture(naming.cell)}
                value={chosen.name}
                onChange={(name, style) => setChosen({ name, style })}
            />
        </ToolPanel>
    )

    const canvas = (
        <MapCanvas
            model={model}
            renderOptions={map.options}
            layers={layers}
            generating={map.generating}
            paintTile={map.paintTile}
            kingdomNames={kingdomNames}
            highlight={highlight}
            onPickArea={onPickArea}
            suppressCard={!!area}
            places={placeNames}
            onNamePlace={confirmed && signedIn && entry ? startNaming : undefined}
            namingHint={
                !confirmed
                    ? 'Use this map first, then keep and name its places.'
                    : 'Sign in to keep places and name them in your library.'
            }
            zoomButtons={!phone}
            onSettlementCount={onSettlementCount}
        />
    )

    return (
        <Deck>
            <span className="ds-sr-only" role="status">
                {announce}
            </span>
            <MapArea>
                {canvas}
                {screen}
                <TopRight>
                    <TopButtons>
                        {confirmed && (
                            <ActionPad
                                $lit={area?.kind === 'contents'}
                                aria-expanded={area?.kind === 'contents'}
                                onClick={() => {
                                    setLayersOpen(false)
                                    setArea((a) => (a?.kind === 'contents' ? null : { kind: 'contents' }))
                                }}
                            >
                                <BookOpen size={16} aria-hidden />
                                Contents {toName > 0 && <Muted>{toName} to name</Muted>}
                            </ActionPad>
                        )}
                        <ActionPad
                            $lit={layersOpen}
                            aria-expanded={layersOpen}
                            aria-controls="map-layers"
                            onClick={() => {
                                if (area?.kind === 'contents') setArea(null)
                                setLayersOpen((v) => !v)
                            }}
                        >
                            <Layers size={16} aria-hidden />
                            Layers <Muted>{layersLabel}</Muted>
                        </ActionPad>
                    </TopButtons>
                    {layersOpen && (
                        <Popover id="map-layers" role="group" aria-label="Layers">
                            {layersList}
                        </Popover>
                    )}
                </TopRight>
                {confirmed && counts.total > 0 && (
                    <Hint>
                        <MapPin size={16} aria-hidden />
                        {hint}
                    </Hint>
                )}
                {!phone && panel}
                {namingPanel}
            </MapArea>

            {!confirmed && !phone && (
                <Bottom aria-label="Map settings">
                    <Group>
                        <WellLabel as="span" aria-hidden>
                            Step
                        </WellLabel>
                        {stepPads}
                    </Group>
                    <Group>
                        <WellLabel as="span" aria-hidden>
                            Presets
                        </WellLabel>
                        {presetPads}
                    </Group>
                    <Group style={{ flex: '1 1 520px' }}>
                        <WellLabel as="span" aria-hidden>
                            Shape
                        </WellLabel>
                        <Shape>{shapeFaders}</Shape>
                    </Group>
                    <FineTuneButton
                        $lit={fineTuneOpen}
                        aria-expanded={fineTuneOpen}
                        aria-controls="map-fine-tune"
                        onClick={() => setFineTuneOpen((v) => !v)}
                    >
                        <SlidersHorizontal size={16} aria-hidden />
                        Fine-tune <Muted>{fineTuneCount} more</Muted>
                    </FineTuneButton>
                    {fineTuneOpen && (
                        <FineTune id="map-fine-tune" role="group" aria-label="Fine-tune">
                            {fineTune}
                        </FineTune>
                    )}
                </Bottom>
            )}

            {phone && (
                <Sheet aria-label="Map settings">
                    {confirmed ? (
                        <>
                            {panel ?? (
                                <>
                                    <Caption>{hint.replace('Click', 'Tap').replace('clicks', 'taps')}</Caption>
                                    <Pad onClick={() => setArea({ kind: 'contents' })}>
                                        Contents{toName > 0 && ` · ${toName} to name`}
                                    </Pad>
                                </>
                            )}
                            <WellLabel>Layers</WellLabel>
                            <PhoneLayers>{layersList}</PhoneLayers>
                        </>
                    ) : (
                        <>
                            {stepPads}
                            <Tabs role="tablist" aria-label="Map settings">
                                {(['presets', 'shape', 'layers'] as const).map((t) => (
                                    <Pad
                                        key={t}
                                        role="tab"
                                        id={`map-tab-${t}`}
                                        aria-selected={phoneTab === t}
                                        aria-controls={`map-panel-${t}`}
                                        $lit={phoneTab === t}
                                        onClick={() => setPhoneTab(t)}
                                    >
                                        {t === 'presets' ? 'Presets' : t === 'shape' ? 'Shape' : 'Layers'}
                                    </Pad>
                                ))}
                            </Tabs>
                            <div role="tabpanel" id={`map-panel-${phoneTab}`} aria-labelledby={`map-tab-${phoneTab}`}>
                                {phoneTab === 'presets' && presetPads}
                                {phoneTab === 'shape' && (
                                    <Shape>
                                        {shapeFaders}
                                        <Pad
                                            $lit={fineTuneOpen}
                                            aria-expanded={fineTuneOpen}
                                            onClick={() => setFineTuneOpen((v) => !v)}
                                        >
                                            Fine-tune · {fineTuneCount} more
                                        </Pad>
                                        {fineTuneOpen && <FineTune>{fineTune}</FineTune>}
                                    </Shape>
                                )}
                                {phoneTab === 'layers' && <PhoneLayers>{layersList}</PhoneLayers>}
                            </div>
                            <Caption>{caption}</Caption>
                            <StickyAction $lit onClick={confirmStep}>
                                <Check size={18} aria-hidden />
                                Use this map
                            </StickyAction>
                        </>
                    )}
                </Sheet>
            )}
        </Deck>
    )
}
