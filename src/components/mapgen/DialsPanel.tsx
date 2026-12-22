import React, { useEffect, useState } from 'react'
import styled from 'styled-components'
import { Button, Details, Select, Switch } from '@digdir/designsystemet-react'
import { MapConfig } from '../../mapgen/generate'
import { TemplateName, TEMPLATES } from '../../mapgen/heightmap'
import { RenderOptions } from '../../mapgen/renderOptions'

const Panel = styled.aside`
    width: 300px;
    flex-shrink: 0;
    /* A flex item that's itself flex-direction: column defaults to
       min-height: auto, which lets it grow to fit all its content instead
       of respecting the height the row flex above stretches it to — which
       silently defeats overflow-y: auto on Body below. This is the fix. */
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-right: 1px solid var(--tm-hairline);
    background: var(--tm-surface);

    @media (max-width: 767px) {
        width: auto;
        flex: 1;
        border-right: none;
        border-top: 1px solid var(--tm-hairline);
    }
`

// Stays put while the sections below scroll, so the primary action and the
// seed are always in reach.
const Header = styled.div`
    flex-shrink: 0;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    border-bottom: 1px solid var(--tm-hairline);
`

const SeedRow = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.8rem;
    color: var(--tm-ink-muted);
`

const SeedInput = styled.input`
    flex: 1;
    min-width: 0;
    padding: 4px 8px;
    font: inherit;
    font-variant-numeric: tabular-nums;
    color: var(--tm-ink);
    background: transparent;
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-control);

    &:focus-visible {
        outline: 2px solid var(--ds-color-focus-outer, var(--ds-color-accent-base-default));
        outline-offset: 1px;
    }
`

const Body = styled.div`
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    /* Stop scroll chaining at the panel's own top/bottom — without this,
       once the panel can't scroll any further, the wheel event keeps going
       and scrolls the page underneath it instead. */
    overscroll-behavior-y: contain;
`

const SectionContent = styled.div`
    display: flex;
    flex-direction: column;
    gap: 16px;
`

const Layer = styled.div`
    display: flex;
    flex-direction: column;
    gap: 10px;
`

// Settings that belong to a layer sit indented under its switch, with a
// guide line, so the pairing reads at a glance.
const LayerSettings = styled.div`
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-left: 10px;
    padding-left: 14px;
    border-left: 2px solid var(--tm-hairline);
`

const DialGroup = styled.label`
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.85rem;
    color: var(--tm-ink);
`

const DialHeader = styled.span`
    display: flex;
    justify-content: space-between;
`

const DialValue = styled.span`
    color: var(--tm-ink-muted);
    font-variant-numeric: tabular-nums;
`

const Range = styled.input`
    width: 100%;
    margin: 0;
    accent-color: var(--ds-color-accent-base-default);
`

type SliderProps = {
    label: string
    value: number
    min: number
    max: number
    step?: number
    unit?: string
    onChange: (value: number) => void
}

const Slider = ({ label, value, min, max, step = 1, unit = '', onChange }: SliderProps) => (
    <DialGroup>
        <DialHeader>
            {label}
            <DialValue aria-hidden>
                {value}
                {unit}
            </DialValue>
        </DialHeader>
        <Range
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-valuetext={`${value}${unit}`}
            onChange={(e) => onChange(Number(e.target.value))}
        />
    </DialGroup>
)

type LayerToggleProps = {
    label: string
    description?: string
    checked: boolean
    onChange: (checked: boolean) => void
    // Some settings stay meaningful while the layer is hidden (e.g. region
    // count still drives naming), so they're shown regardless.
    alwaysShowSettings?: boolean
    children?: React.ReactNode
}

const LayerToggle = ({ label, description, checked, onChange, alwaysShowSettings, children }: LayerToggleProps) => (
    <Layer>
        <Switch
            label={label}
            description={description}
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            position="end"
            data-size="sm"
        />
        {children && (checked || alwaysShowSettings) && <LayerSettings>{children}</LayerSettings>}
    </Layer>
)

const Section = ({
    title,
    defaultOpen = true,
    children,
}: {
    title: string
    defaultOpen?: boolean
    children: React.ReactNode
}) => (
    <Details defaultOpen={defaultOpen} data-size="sm">
        <Details.Summary>{title}</Details.Summary>
        <Details.Content>
            <SectionContent>{children}</SectionContent>
        </Details.Content>
    </Details>
)

// Lets the user type freely and only commits a valid number on blur/Enter,
// so a half-typed seed doesn't regenerate the map on every keystroke.
const SeedField = ({ seed, onChange }: { seed: number; onChange: (seed: number) => void }) => {
    const [draft, setDraft] = useState(String(seed))
    useEffect(() => setDraft(String(seed)), [seed])

    const commit = () => {
        const parsed = Number.parseInt(draft, 10)
        if (Number.isFinite(parsed) && parsed >= 0) onChange(parsed)
        else setDraft(String(seed))
    }

    return (
        <SeedRow>
            <label htmlFor="map-seed">Seed</label>
            <SeedInput
                id="map-seed"
                inputMode="numeric"
                value={draft}
                onChange={(e) => setDraft(e.target.value.replace(/\D/g, ''))}
                onBlur={commit}
                onKeyDown={(e) => e.key === 'Enter' && commit()}
            />
            <Button
                variant="tertiary"
                data-size="sm"
                onClick={() => navigator.clipboard?.writeText(String(seed))}
                aria-label="Copy seed"
            >
                Copy
            </Button>
        </SeedRow>
    )
}

type Props = {
    config: MapConfig
    onChange: (config: MapConfig) => void
    onRandomizeSeed: () => void
    onReset: () => void
    renderOptions: RenderOptions
    onRenderOptionsChange: (options: RenderOptions) => void
    /** Saving to the library, under the main action. */
    saveSlot?: React.ReactNode
}

export const DialsPanel = ({
    config,
    onChange,
    onRandomizeSeed,
    onReset,
    renderOptions,
    onRenderOptionsChange,
    saveSlot,
}: Props) => {
    const set = <K extends keyof MapConfig>(key: K, value: MapConfig[K]) => onChange({ ...config, [key]: value })
    const setRender = <K extends keyof RenderOptions>(key: K, value: RenderOptions[K]) =>
        onRenderOptionsChange({ ...renderOptions, [key]: value })

    return (
        <Panel aria-label="Map settings">
            <Header>
                <Button onClick={onRandomizeSeed}>Generate new map</Button>
                {saveSlot}
                <SeedField seed={config.seed} onChange={(seed) => set('seed', seed)} />
                <Button variant="tertiary" data-size="sm" onClick={onReset}>
                    Reset settings
                </Button>
            </Header>

            <Body>
                <Section title="Terrain">
                    <DialGroup>
                        Template
                        <Select
                            data-size="sm"
                            value={config.template}
                            onChange={(e) => set('template', e.target.value as TemplateName)}
                        >
                            {TEMPLATES.map((t) => (
                                <Select.Option key={t.value} value={t.value}>
                                    {t.label}
                                </Select.Option>
                            ))}
                        </Select>
                    </DialGroup>
                    <Slider
                        label="Cell count"
                        value={config.cellCount}
                        min={500}
                        max={50000}
                        step={500}
                        onChange={(v) => set('cellCount', v)}
                    />
                    <Slider
                        label="Sea level"
                        value={config.seaLevel}
                        min={0}
                        max={60}
                        onChange={(v) => set('seaLevel', v)}
                    />
                </Section>

                <Section title="Water">
                    <LayerToggle
                        label="Coastline"
                        checked={renderOptions.showCoastline}
                        onChange={(v) => setRender('showCoastline', v)}
                    >
                        <Slider
                            label="Smoothing"
                            value={renderOptions.coastlineSmoothing}
                            min={0}
                            max={3}
                            onChange={(v) => setRender('coastlineSmoothing', v)}
                        />
                    </LayerToggle>
                    <LayerToggle
                        label="Rivers"
                        checked={renderOptions.showRivers}
                        onChange={(v) => setRender('showRivers', v)}
                    >
                        <Slider
                            label="Density"
                            value={renderOptions.riverDensity}
                            min={1}
                            max={30}
                            unit="%"
                            onChange={(v) => setRender('riverDensity', v)}
                        />
                    </LayerToggle>
                    <LayerToggle
                        label="Lakes"
                        checked={renderOptions.showLakes}
                        onChange={(v) => setRender('showLakes', v)}
                    />
                </Section>

                <Section title="Climate">
                    <LayerToggle
                        label="Biomes"
                        checked={renderOptions.showBiomes}
                        onChange={(v) => setRender('showBiomes', v)}
                    >
                        <Slider
                            label="Temperature bias"
                            value={renderOptions.temperatureBias}
                            min={-15}
                            max={15}
                            onChange={(v) => setRender('temperatureBias', v)}
                        />
                        <Slider
                            label="Moisture bias"
                            value={renderOptions.moistureBias}
                            min={-30}
                            max={30}
                            onChange={(v) => setRender('moistureBias', v)}
                        />
                    </LayerToggle>
                </Section>

                <Section title="Civilization">
                    <LayerToggle
                        label="Settlements"
                        checked={renderOptions.showSettlements}
                        onChange={(v) => setRender('showSettlements', v)}
                    >
                        <Slider
                            label="Count"
                            value={renderOptions.settlementCount}
                            min={1}
                            max={150}
                            onChange={(v) => setRender('settlementCount', v)}
                        />
                    </LayerToggle>
                    <LayerToggle
                        label="Roads"
                        checked={renderOptions.showRoads}
                        onChange={(v) => setRender('showRoads', v)}
                    />
                    <LayerToggle
                        label="States"
                        description="Kingdoms — also shape place names"
                        checked={renderOptions.showStates}
                        onChange={(v) => setRender('showStates', v)}
                        alwaysShowSettings
                    >
                        <Slider
                            label="Count"
                            value={renderOptions.stateCount}
                            min={1}
                            max={12}
                            onChange={(v) => setRender('stateCount', v)}
                        />
                    </LayerToggle>
                    {/* Regions are always computed (they drive place naming);
                        the switch only toggles drawing the overlay, so the
                        count stays visible either way. */}
                    <LayerToggle
                        label="Regions"
                        description="Cultures — also shape place names"
                        checked={renderOptions.showRegions}
                        onChange={(v) => setRender('showRegions', v)}
                        alwaysShowSettings
                    >
                        <Slider
                            label="Count"
                            value={renderOptions.regionCount}
                            min={1}
                            max={12}
                            onChange={(v) => setRender('regionCount', v)}
                        />
                    </LayerToggle>
                </Section>

                <Section title="Points of interest" defaultOpen={false}>
                    <LayerToggle
                        label="Show points of interest"
                        checked={renderOptions.showPois}
                        onChange={(v) => setRender('showPois', v)}
                    >
                        <Slider
                            label="Count"
                            value={renderOptions.poiCount}
                            min={1}
                            max={40}
                            onChange={(v) => setRender('poiCount', v)}
                        />
                    </LayerToggle>
                </Section>

                <Section title="Advanced" defaultOpen={false}>
                    <LayerToggle
                        label="Cell borders"
                        checked={renderOptions.showCellBorders}
                        onChange={(v) => setRender('showCellBorders', v)}
                    />
                    <Slider
                        label="Relaxation passes"
                        value={config.relaxIterations}
                        min={0}
                        max={6}
                        onChange={(v) => set('relaxIterations', v)}
                    />
                </Section>
            </Body>
        </Panel>
    )
}
