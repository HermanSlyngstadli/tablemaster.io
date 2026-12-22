import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import styled from 'styled-components'
import { PageContainer } from '../components/PageContainer'
import { MapCanvas, PlaceNames, PlaceToName, placeKey } from '../components/mapgen/MapCanvas'
import { DialsPanel } from '../components/mapgen/DialsPanel'
import { MapSaveBox } from '../components/mapgen/MapSaveBox'
import { Notice } from '../components/Notice'
import { Button } from '../components/Button'
import { PanelActions, SavesAs, ToolPanel } from '../components/ToolPanel'
import { NamePicker } from '../components/names/NamePicker'
import { keyAccessibleName, keyCode } from '../components/keys/keys'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { PLACES } from '../names/sources'
import { defaultMapConfig, generateMap, MapConfig } from '../mapgen/generate'
import { TEMPLATES } from '../mapgen/heightmap'
import { randomSeed } from '../mapgen/rng'
import { defaultRenderOptions, RenderOptions } from '../mapgen/renderOptions'
import { LibraryRow, nextKeyNumber, toKeyedEntry } from '../services/library'
import { Json } from '../database-generated.types'

// The map generator fills the work area exactly: the dial panel scrolls on
// its own and the map takes whatever width is left, so the page never scrolls.
// Phones stack them instead: the map on top, the settings scrolling below.
const FixedPageContainer = styled(PageContainer)`
    height: 100%;
    overflow: hidden;

    @media (max-width: 767px) {
        flex-direction: column;
    }
`

const MapArea = styled.div`
    flex-grow: 1;
    position: relative;
    overflow: hidden;

    @media (max-width: 767px) {
        flex: 0 0 42%;
        order: -1;
    }
`

const Floating = styled.div`
    position: absolute;
    z-index: 2;
    top: var(--tm-space-lg);
    left: var(--tm-space-lg);
    right: var(--tm-space-lg);
    max-width: 520px;
`

/**
 * A settlement named in the library: its cell, the name the generator gave
 * it (so the name only sticks to the same settlement), and the L entry.
 */
type PlaceRef = { cell: number; generated: string; entry: string }

/** What a saved map keeps in its library entry: enough to draw it again exactly. */
type MapEntryData = { tool: 'maps'; config: MapConfig; render: RenderOptions; places?: PlaceRef[] }

/** What a location named on a map keeps in its entry. */
type PlaceEntryData = {
    tool: 'names'
    kind: 'places'
    style: string | null
    map: { entry: string | null; cell: number }
}

// The map's naming styles are a subset of the name generator's place styles.
const PICKER_STYLE: Record<string, string> = { dyr: 'norwegianNature' }

const TIER_LABEL = { city: 'City', town: 'Town', village: 'Village' } as const

const isMapEntry = (row: LibraryRow) => (row.data as { tool?: string } | null)?.tool === 'maps'

// Saved settings over today's defaults, so a map saved before a new dial
// existed still opens.
const readEntry = (row: LibraryRow) => {
    const data = row.data as Partial<MapEntryData>
    return {
        config: { ...defaultMapConfig, ...data.config },
        render: { ...defaultRenderOptions, ...data.render },
        places: Array.isArray(data.places) ? data.places : [],
    }
}

const sameSettings = (row: LibraryRow, config: MapConfig, render: RenderOptions) => {
    const saved = readEntry(row)
    return (
        JSON.stringify(saved.config) === JSON.stringify(config) &&
        JSON.stringify(saved.render) === JSON.stringify(render)
    )
}

const describe = (config: MapConfig) => {
    const template = TEMPLATES.find((t) => t.value === config.template)?.label ?? config.template
    return {
        description: `${template}, ${config.cellCount.toLocaleString('en')} cells, sea level ${config.seaLevel}. Seed ${
            config.seed
        }.`,
        tags: [template],
    }
}

export const FantasyMap = () => {
    const [config, setConfig] = useState<MapConfig>(defaultMapConfig)
    const [renderOptions, setRenderOptions] = useState<RenderOptions>(defaultRenderOptions)
    const [searchParams, setSearchParams] = useSearchParams()
    const library = useLibrary()
    const [entryId, setEntryId] = useState<string | null>(null)
    const [openError, setOpenError] = useState<string | null>(null)
    const { user } = useAuth()
    const { campaign } = useCampaign()
    // Settlements named in the library. Kept with the map when it's saved.
    const [places, setPlaces] = useState<PlaceRef[]>([])
    const [announce, setAnnounce] = useState('')

    // Regenerating is just "run the pipeline again with a new config" — no
    // hidden state to keep in sync, so any terrain dial can drive it
    // directly. renderOptions is kept separate on purpose: those are
    // cosmetic (coastline smoothing, layer toggles) and only need a redraw,
    // not a terrain regeneration.
    const model = useMemo(() => generateMap(config), [config])

    // /map/fantasy?open=M3 opens a saved map once the library has loaded.
    // Only once per address: later library changes must not undo dial changes.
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
            setEntryId(row.id)
            setOpenError(null)
        } else {
            setOpenError(`There's no saved map ${openCode} in this campaign.`)
        }
    }, [openCode, library.loading, library.findByCode])

    const entry = entryId ? library.entries.find((e) => e.id === entryId) ?? null : null
    const changed = entry ? !sameSettings(entry, config, renderOptions) : false

    // Keep the address pointing at the open map, so a reload or a shared
    // link brings it back.
    const showInAddress = (row: LibraryRow) => setSearchParams({ open: keyCode(toKeyedEntry(row)) }, { replace: true })

    const saveNew = async (name: string) => {
        const data: MapEntryData = { tool: 'maps', config, render: renderOptions, places }
        const row = await library.add({ category: 'M', name, ...describe(config), data: data as unknown as Json })
        setEntryId(row.id)
        showInAddress(row)
    }

    const update = async () => {
        if (!entry) return
        const data: MapEntryData = { tool: 'maps', config, render: renderOptions, places }
        // Only the generated summary changes; a description written by hand stays.
        const generated = describe(readEntry(entry).config).description
        const { description, tags } = describe(config)
        await library.update(entry.id, {
            data: data as unknown as Json,
            ...(entry.description === generated || !entry.description ? { description } : {}),
            tags: Array.from(new Set([...entry.tags.filter((t) => !TEMPLATES.some((x) => x.label === t)), ...tags])),
        })
    }

    // --- Naming places --------------------------------------------------------

    // The names the map shows, straight from the library, so renaming L10 in
    // the library renames it on the map. A deleted entry falls back to the
    // generated name.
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
        // With no campaign yet, the first save makes one and this is its L1.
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
            const styleLabel = chosen.style ? PLACES[chosen.style]?.label : null
            const data: PlaceEntryData = {
                tool: 'names',
                kind: 'places',
                style: chosen.style,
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
            // A saved map keeps the place at once; the dials are left as they are.
            if (entry) {
                await library.update(entry.id, {
                    data: { ...(entry.data as object), places: next } as unknown as Json,
                })
            }
            setAnnounce(`Saved as ${keyAccessibleName(toKeyedEntry(row))}`)
            setNaming(null)
        } catch (err) {
            setNamingError(`Couldn't save the place: ${(err as Error).message}`)
        } finally {
            setSavingPlace(false)
        }
    }

    return (
        <FixedPageContainer>
            <DialsPanel
                config={config}
                onChange={setConfig}
                onRandomizeSeed={() => setConfig((c) => ({ ...c, seed: randomSeed() }))}
                // Resets the dials but keeps the current seed, so the user
                // stays on the same map rather than losing it.
                onReset={() => {
                    setConfig((c) => ({ ...defaultMapConfig, seed: c.seed }))
                    setRenderOptions(defaultRenderOptions)
                }}
                renderOptions={renderOptions}
                onRenderOptionsChange={setRenderOptions}
                saveSlot={<MapSaveBox entry={entry} changed={changed} onSaveNew={saveNew} onUpdate={update} />}
            />
            <MapArea>
                <h1 className="ds-sr-only">Map generator</h1>
                {openError && (
                    <Floating>
                        <Notice tone="error">{openError}</Notice>
                    </Floating>
                )}
                <span className="ds-sr-only" role="status">
                    {announce}
                </span>
                <MapCanvas
                    model={model}
                    renderOptions={renderOptions}
                    places={placeNames}
                    onNamePlace={user ? startNaming : undefined}
                    namingHint="Sign in to name places and keep them in your library."
                />
                {naming && (
                    <ToolPanel
                        title="Name this place"
                        eyebrow={`Map generator · ${TIER_LABEL[naming.tier]}`}
                        onClose={() => setNaming(null)}
                        fallbackFocus={() =>
                            // The new key in the place's card, which replaced the button that opened this.
                            document.querySelector<HTMLElement>('#map-marker-card a')
                        }
                        footer={
                            <>
                                {namingError && <Notice tone="error">{namingError}</Notice>}
                                {!entry && (
                                    <Notice tone="warning">
                                        This map isn&apos;t saved. The place goes to your library now; save the map to
                                        keep its name on it.
                                    </Notice>
                                )}
                                <SavesAs
                                    code={nextNumber ? `L${nextNumber}` : null}
                                    name={chosen.name}
                                    empty="Pick or type a name to save it as a location."
                                />
                                <PanelActions>
                                    <Button
                                        type="button"
                                        onClick={savePlace}
                                        disabled={!chosen.name.trim() || savingPlace}
                                    >
                                        {savingPlace ? 'Saving…' : 'Save to library'}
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
                            value={chosen.name}
                            onChange={(name, style) => setChosen({ name, style })}
                        />
                    </ToolPanel>
                )}
            </MapArea>
        </FixedPageContainer>
    )
}
