import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import styled from 'styled-components'
import { PageContainer } from '../components/PageContainer'
import { MapCanvas } from '../components/mapgen/MapCanvas'
import { DialsPanel } from '../components/mapgen/DialsPanel'
import { MapSaveBox } from '../components/mapgen/MapSaveBox'
import { Notice } from '../components/Notice'
import { keyCode } from '../components/keys/keys'
import { useLibrary } from '../contexts/LibraryContext'
import { defaultMapConfig, generateMap, MapConfig } from '../mapgen/generate'
import { TEMPLATES } from '../mapgen/heightmap'
import { randomSeed } from '../mapgen/rng'
import { defaultRenderOptions, RenderOptions } from '../mapgen/renderOptions'
import { LibraryRow, toKeyedEntry } from '../services/library'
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

/** What a saved map keeps in its library entry: enough to draw it again exactly. */
type MapEntryData = { tool: 'maps'; config: MapConfig; render: RenderOptions }

const isMapEntry = (row: LibraryRow) => (row.data as { tool?: string } | null)?.tool === 'maps'

// Saved settings over today's defaults, so a map saved before a new dial
// existed still opens.
const readEntry = (row: LibraryRow) => {
    const data = row.data as Partial<MapEntryData>
    return {
        config: { ...defaultMapConfig, ...data.config },
        render: { ...defaultRenderOptions, ...data.render },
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
        const data: MapEntryData = { tool: 'maps', config, render: renderOptions }
        const row = await library.add({ category: 'M', name, ...describe(config), data: data as unknown as Json })
        setEntryId(row.id)
        showInAddress(row)
    }

    const update = async () => {
        if (!entry) return
        const data: MapEntryData = { tool: 'maps', config, render: renderOptions }
        // Only the generated summary changes; a description written by hand stays.
        const generated = describe(readEntry(entry).config).description
        const { description, tags } = describe(config)
        await library.update(entry.id, {
            data: data as unknown as Json,
            ...(entry.description === generated || !entry.description ? { description } : {}),
            tags: Array.from(new Set([...entry.tags.filter((t) => !TEMPLATES.some((x) => x.label === t)), ...tags])),
        })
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
                <MapCanvas model={model} renderOptions={renderOptions} />
            </MapArea>
        </FixedPageContainer>
    )
}
