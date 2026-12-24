import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import styled from 'styled-components'
import { ChevronLeft, Image, Layers } from 'lucide-react'
import { MapCanvas } from '../components/mapgen/MapCanvas'
import { Pad } from '../components/deck/Deck'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { standardMapConfig } from '../mapgen/generate'
import { MapEdits } from '../mapgen/politics'
import { defaultRenderOptions, RenderOptions } from '../mapgen/renderOptions'
import { STANDARD_MAPS, StandardMapName } from '../mapgen/standardMaps'
import { useGeneratedMap } from '../mapgen/useGeneratedMap'

/*
 * A hand-drawn map remade as a Voronoi map (see mapgen/standardMaps): its
 * coast, mountains, rivers and places are the drawing's, the rest the
 * generator's. It pans, zooms and sharpens like a generated map; the drawing
 * itself is a button away.
 */

const LAYERS: { key: keyof RenderOptions; label: string }[] = [
    { key: 'showCoastline', label: 'Coastline' },
    { key: 'showRivers', label: 'Rivers' },
    { key: 'showLakes', label: 'Lakes' },
    { key: 'showBiomes', label: 'Biomes' },
    { key: 'showRoads', label: 'Roads' },
    { key: 'showSettlements', label: 'Places' },
    { key: 'showCellBorders', label: 'Cell borders' },
    { key: 'showHexGrid', label: 'Hex grid' },
]

const NO_EDITS: MapEdits = {}
const NO_KEPT: ReadonlySet<number> = new Set()

export const StandardMap = ({ name, drawingPath }: { name: StandardMapName; drawingPath: string }) => {
    const phone = useMediaQuery('(max-width: 767px)')
    const config = useMemo(() => standardMapConfig(name), [name])
    const [options, setOptions] = useState<RenderOptions>(() => ({
        ...defaultRenderOptions,
        riverDensity: STANDARD_MAPS[name].riverDensity,
    }))
    const [layersOpen, setLayersOpen] = useState(false)
    const map = useGeneratedMap(config, options, NO_EDITS, NO_KEPT)
    const title = STANDARD_MAPS[name].title
    const layersOn = LAYERS.filter((l) => options[l.key]).length

    return (
        <Page>
            <h1 className="ds-sr-only">{title} map</h1>
            <MapCanvas
                model={map.model}
                renderOptions={map.options}
                layers={map.layers}
                generating={map.generating}
                paintTile={map.paintTile}
                zoomButtons={!phone}
            />
            <TopLeft>
                <ActionPad as={Link} to="/map" aria-label="All maps">
                    <ChevronLeft size={18} aria-hidden />
                    {!phone && 'Maps'}
                </ActionPad>
                <Title>{title}</Title>
            </TopLeft>
            <TopRight>
                <Buttons>
                    <ActionPad as={Link} to={drawingPath}>
                        <Image size={16} aria-hidden />
                        Drawn map
                    </ActionPad>
                    <ActionPad
                        $lit={layersOpen}
                        aria-expanded={layersOpen}
                        aria-controls="standard-map-layers"
                        onClick={() => setLayersOpen((v) => !v)}
                    >
                        <Layers size={16} aria-hidden />
                        {phone ? <span className="ds-sr-only">Layers</span> : 'Layers'}
                        {!phone && (
                            <Muted>
                                {layersOn} of {LAYERS.length}
                            </Muted>
                        )}
                    </ActionPad>
                </Buttons>
                {layersOpen && (
                    <Popover id="standard-map-layers" role="group" aria-label="Layers">
                        {LAYERS.map((l) => (
                            <SwitchRow key={l.key}>
                                <span>{l.label}</span>
                                <input
                                    type="checkbox"
                                    role="switch"
                                    checked={options[l.key] as boolean}
                                    onChange={(e) => setOptions((o) => ({ ...o, [l.key]: e.target.checked }))}
                                />
                            </SwitchRow>
                        ))}
                    </Popover>
                )}
            </TopRight>
        </Page>
    )
}

export const MakonosStandardMap = () => <StandardMap name="makonos" drawingPath="/map/makonos/drawn" />
export const PiratStandardMap = () => <StandardMap name="pirat" drawingPath="/map/pirat/drawn" />

const Page = styled.main.attrs({ 'data-color-scheme': 'dark' })`
    position: fixed;
    inset: 0;
    overflow: hidden;
    background: #14233a;
    color: var(--tm-on-plum);
    --map-card-top: 76px;
`

const Overlay = styled.div`
    position: absolute;
    z-index: 4;
    top: 14px;
    display: flex;
    gap: 8px;
`

const TopLeft = styled(Overlay)`
    left: 16px;
    align-items: center;
`

const TopRight = styled(Overlay)`
    right: 16px;
    flex-direction: column;
    align-items: flex-end;
`

const Buttons = styled.div`
    display: flex;
    gap: 8px;
`

const ActionPad = styled(Pad)`
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 0 16px;
    white-space: nowrap;
    text-decoration: none;
`

const Title = styled.span`
    padding: 0 6px;
    font: 700 22px / 1.2 var(--tm-font);
    color: #fff;
    text-shadow: 0 1px 8px rgba(0, 0, 0, 0.7);
`

const Muted = styled.span`
    font-weight: 400;
    opacity: 0.72;
`

const Popover = styled.div`
    width: 240px;
    max-height: min(480px, calc(100vh - 100px));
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
`
