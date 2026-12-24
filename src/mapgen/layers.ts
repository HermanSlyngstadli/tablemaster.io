import { latitudesOf, MapModel } from './generate'
import { standardSettlements, standardSites } from './standardMaps'
import { computeWaterFlow, extractRiverNetwork, extractRivers, identifyGridLakes, identifyLakes } from './hydrology'
import { ClimateModel, ClimateModelV2, computeClimate, computeClimateV2, defaultClimateOptions } from './climate'
import { pickSettlementSites, nameSettlements } from './settlements'
import { generateRegions } from './regions'
import { generateStates } from './states'
import { placePointsOfInterest } from './pointsOfInterest'
import { generateRoads } from './roads'
import { resolveNamingStyle } from './naming'
import { createRng } from './rng'
import { RenderOptions } from './renderOptions'
import { generateProvinces, provinceCountFor } from './provinces'
import { applyEdits, editedBasis, MapEdits } from './politics'
import { seededName } from './nameIdeas'
import { smoothPath, traceCoastline } from './coastline'
import { paintTerrain, traceShore } from './terrainImage'

/*
 * Everything drawn on a map besides the terrain itself, derived from the
 * model and the render options: water, climate, settlements, kingdoms,
 * cultures, regions and places of interest. Shared by the canvas that draws
 * them and the page that edits them, so both see the same kingdoms.
 *
 * `edits` are the owner's changes to kingdoms, regions and cultures (see
 * politics.ts); `keptCells` are settlements kept in the library, whose names
 * a culture's new naming style leaves alone.
 *
 * A pipeline remembers each stage and works it out again only when what it
 * reads has changed, so moving one dial redoes only the stages after it. It
 * runs in the map worker (mapWorker.ts); inputs arrive there as copies, so
 * the edits and kept places are compared by value.
 */

type Stage = { deps: unknown[]; value: unknown }

const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]))

export function createLayerPipeline() {
    const stages = new Map<string, Stage>()
    const memo = <T>(name: string, make: () => T, deps: unknown[]): T => {
        const stage = stages.get(name)
        if (stage && same(stage.deps, deps)) return stage.value as T
        const value = make()
        stages.set(name, { deps, value })
        return value
    }
    return (model: MapModel, renderOptions: RenderOptions, edits: MapEdits, keptCells: ReadonlySet<number>) =>
        layersFor(memo, model, renderOptions, edits, keptCells)
}

type Memo = <T>(name: string, make: () => T, deps: unknown[]) => T

function layersFor(
    memo: Memo,
    model: MapModel,
    renderOptions: RenderOptions,
    edits: MapEdits,
    keptCells: ReadonlySet<number>
) {
    // Compared by value: a copy of the same edits redoes nothing.
    const editsKey = JSON.stringify(edits)
    const culturesKey = JSON.stringify(edits.cultures ?? {})
    const keptKey = [...keptCells].sort((a, b) => a - b).join(',')

    // Shared by rivers and lakes below, so the flow (steepest-descent,
    // accumulated flux) is computed once rather than twice.
    const flow = memo(
        'flow',
        () => {
            const { graph, heights, config } = model
            return computeWaterFlow(graph, heights, (cell) => heights[cell] >= config.seaLevel)
        },
        [model]
    )

    // Same idea as coastline: derived from the model, cheap enough to redo
    // whenever the density dial moves without touching the terrain itself.
    const rivers = memo(
        'rivers',
        () => {
            const { graph, heights, config, terrain } = model
            if (terrain) return extractRiverNetwork(terrain, config.seaLevel, renderOptions.riverDensity, config.seed)
            return extractRivers(
                graph,
                heights,
                (cell) => heights[cell] >= config.seaLevel,
                flow,
                renderOptions.riverDensity
            )
        },
        [model, flow, renderOptions.riverDensity]
    )

    // A lake is exactly the dead end a river's flow hits when it has nowhere
    // lower left to drain — same flux-significance bar as rivers (the
    // riverDensity dial), so one dial governs both instead of a separate
    // lake-density control.
    const lakes = memo(
        'lakes',
        () => {
            if (!renderOptions.showLakes) return []
            const { graph, heights, config, terrain } = model
            if (terrain) return identifyGridLakes(graph, terrain, renderOptions.riverDensity)
            return identifyLakes(
                graph,
                heights,
                (cell) => heights[cell] >= config.seaLevel,
                flow,
                renderOptions.riverDensity
            )
        },
        [model, flow, renderOptions.riverDensity, renderOptions.showLakes]
    )

    // O(1) per-cell lookup for the main fill loop below, instead of
    // scanning every lake's cell list once per cell.
    const lakeCells = memo(
        'lakeCells',
        () => {
            const set = new Set<number>()
            for (const lake of lakes) for (const cell of lake.cells) set.add(cell)
            return set
        },
        [lakes]
    )

    // Reused by the click-to-inspect info card's "on a river" detail.
    const riverCells = memo(
        'riverCells',
        () => {
            const set = new Set<number>()
            for (const river of rivers) for (const cell of river.cells) set.add(cell)
            return set
        },
        [rivers]
    )

    // Depends on rivers (for the moisture bonus) as well as the model —
    // still cheap (a BFS pass over land cells), so it's a redraw-time
    // derivation rather than something that reruns the terrain pipeline.
    // Version 2 also says which land is above the trees and which is marsh.
    const climate = memo(
        'climate',
        (): ClimateModel | ClimateModelV2 => {
            const { graph, heights, config, terrain } = model
            const options = {
                ...defaultClimateOptions,
                temperatureBias: renderOptions.temperatureBias,
                moistureBias: renderOptions.moistureBias,
                latitudes: latitudesOf(config),
            }
            if (terrain) return computeClimateV2(graph, heights, config.seaLevel, terrain, rivers, options)
            return computeClimate(graph, heights, config.seaLevel, rivers, options)
        },
        [model, rivers, renderOptions.temperatureBias, renderOptions.moistureBias]
    )

    // Placement only — no names yet. Naming needs to know which state/region
    // a site falls in, which isn't known until those layers exist below, so
    // this deliberately stops at location + tier. A prime offset keeps this
    // RNG stream decorrelated from the terrain pipeline's own.
    const settlementSites = memo(
        'settlementSites',
        () => {
            const { graph, heights, config } = model
            if (config.standard) return standardSites(config.standard, graph, heights, config.seaLevel)
            const rng = createRng((renderOptions.peopleSeed ?? config.seed) + 104729)
            return pickSettlementSites(graph, heights, config.seaLevel, rivers, rng, {
                count: renderOptions.settlementCount,
            })
        },
        [model, rivers, renderOptions.settlementCount, renderOptions.peopleSeed]
    )

    // Connects cities/towns to their nearest few others by cost-weighted
    // path over terrain. Only needs site locations/tiers, not names, so it
    // doesn't have to wait on the naming stage below.
    const roads = memo(
        'roads',
        () => {
            if (!renderOptions.showRoads) return []
            const { graph, heights, config } = model
            return generateRoads(graph, heights, config.seaLevel, settlementSites, { neighborsPerSettlement: 2 })
        },
        [model, settlementSites, renderOptions.showRoads]
    )

    // Cultures — seeded independently of settlements, so a people's
    // heartland isn't forced to be a city. Always computed (not just when
    // shown): naming resolution below falls back to a region's style for
    // any cell no state claims, so this needs to exist even while hidden.
    const regions = memo(
        'regions',
        () => {
            const { graph, heights, config } = model
            const rng = createRng((renderOptions.peopleSeed ?? config.seed) + 224737)
            return generateRegions(graph, heights, config.seaLevel, climate.biome, rng, renderOptions.regionCount)
        },
        [model, climate, renderOptions.regionCount, renderOptions.peopleSeed]
    )

    // Kingdoms — capitals are just the existing "city"-tier settlement
    // sites, so political power lands wherever placement already decided
    // the best sites are. Also always computed, for the same naming reason
    // as regions above — a state's assigned style is what makes every
    // settlement/POI inside its territory sound consistent.
    const states = memo(
        'states',
        () => {
            const { graph, heights, config } = model
            const rng = createRng((renderOptions.peopleSeed ?? config.seed) + 71317)
            return generateStates(graph, heights, config.seaLevel, settlementSites, rng, renderOptions.stateCount)
        },
        [model, settlementSites, renderOptions.stateCount, renderOptions.peopleSeed]
    )

    // Now that states and regions exist, every site can resolve a style —
    // state's wins, region's is the fallback — and settlements actually get
    // named. A distinct offset again for a decorrelated, deterministic
    // stream.
    // The names as generated: one stream for the whole map, so this must stay
    // exactly as it was or every saved map's names would change.
    const baseSettlements = memo(
        'baseSettlements',
        () => {
            const { config } = model
            if (config.standard) return standardSettlements(settlementSites)
            const rng = createRng((renderOptions.peopleSeed ?? config.seed) + 32452867)
            const stateStyles = states.states.map((s) => s.namingStyle)
            const regionStyles = regions.regions.map((r) => r.namingStyle)
            return nameSettlements(
                settlementSites,
                (cell) => resolveNamingStyle(cell, states.owner, stateStyles, regions.owner, regionStyles),
                rng
            )
        },
        [model, settlementSites, states, regions, renderOptions.peopleSeed]
    )

    // A culture given a new naming style renames its unkept places, each from
    // a seed of its own so no other place's name moves. Kept places keep the
    // name they were kept under.
    const settlements = memo(
        'settlements',
        () => {
            const cultureEdits = edits.cultures ?? {}
            if (Object.values(cultureEdits).every((e) => !editedBasis(e))) return baseSettlements
            const seed = (renderOptions.peopleSeed ?? model.config.seed) + 32452867
            const taken = new Set(baseSettlements.map((st) => st.name))
            return baseSettlements.map((settlement) => {
                const culture = regions.owner[settlement.cell]
                const basis = culture !== -1 ? editedBasis(cultureEdits[culture]) : null
                if (!basis || keptCells.has(settlement.cell)) return settlement
                const name = seededName(basis, createRng(seed + settlement.cell * 7919), taken)
                if (!name) return settlement
                taken.add(name)
                return { ...settlement, name }
            })
        },
        [baseSettlements, regions, culturesKey, keptKey, renderOptions.peopleSeed, model]
    )

    // Dungeons, ruins, shrines, camps, landmarks — scored per-type against
    // terrain/biome and distance from settlements (computed once and shared
    // across all five scorers), but named the same state/region-first way
    // as settlements. Independent RNG offset again for determinism without
    // correlating with the other derived layers. Skipped entirely while
    // hidden — this one doesn't gate anything else's correctness.
    const pointsOfInterest = memo(
        'pointsOfInterest',
        () => {
            if (!renderOptions.showPois) return []
            const { graph, heights, config } = model
            const rng = createRng((renderOptions.peopleSeed ?? config.seed) + 15485863)
            const stateStyles = states.states.map((s) => s.namingStyle)
            const regionStyles = regions.regions.map((r) => r.namingStyle)
            return placePointsOfInterest(graph, heights, config.seaLevel, climate.biome, rivers, settlementSites, rng, {
                count: renderOptions.poiCount,
                styleFor: (cell) => resolveNamingStyle(cell, states.owner, stateStyles, regions.owner, regionStyles),
            })
        },
        [
            model,
            climate,
            rivers,
            settlementSites,
            states,
            regions,
            renderOptions.poiCount,
            renderOptions.showPois,
            renderOptions.peopleSeed,
        ]
    )

    // Regions inside the kingdoms: what moves when a border changes. Seeded
    // apart from everything above so adding them changed no existing map.
    const baseProvinces = memo(
        'baseProvinces',
        () => {
            const { graph, heights, config } = model
            const rng = createRng((renderOptions.peopleSeed ?? config.seed) + 6700417)
            return generateProvinces(
                graph,
                heights,
                config.seaLevel,
                rng,
                provinceCountFor(states.states.length),
                states.owner,
                regions.owner,
                regions.regions.map((r) => r.namingStyle)
            )
        },
        [model, states, regions, renderOptions.peopleSeed]
    )

    // A redefined culture renames its regions too, each from its own seed.
    const provinces = memo(
        'provinces',
        () => {
            const cultureEdits = edits.cultures ?? {}
            if (Object.values(cultureEdits).every((e) => !editedBasis(e))) return baseProvinces
            const seed = (renderOptions.peopleSeed ?? model.config.seed) + 6700417
            const taken = new Set(baseProvinces.provinces.map((p) => p.name))
            return {
                ...baseProvinces,
                provinces: baseProvinces.provinces.map((province) => {
                    const basis = province.culture !== -1 ? editedBasis(cultureEdits[province.culture]) : null
                    if (!basis) return province
                    const name = seededName(basis, createRng(seed + province.id * 104729), taken, 9)
                    if (!name) return province
                    taken.add(name)
                    return { ...province, name }
                }),
            }
        },
        [baseProvinces, culturesKey, renderOptions.peopleSeed, model]
    )

    // The kingdoms as edited: regions moved, kingdoms merged, split, named.
    const politics = memo(
        'politics',
        () => {
            const { graph, heights, config } = model
            return applyEdits(graph, heights, config.seaLevel, states, regions, provinces, settlementSites, edits)
        },
        [model, states, regions, provinces, settlementSites, editsKey]
    )

    // The coast as drawn, smoothed by its dial.
    const coastline = memo(
        'coastline',
        () => {
            const { graph, heights, config } = model
            const paths = traceCoastline(graph, (cell) => heights[cell] >= config.seaLevel)
            return paths.map((path) => smoothPath(path, renderOptions.coastlineSmoothing))
        },
        [model, renderOptions.coastlineSmoothing]
    )

    // The land drawn smooth over its cells (see terrainImage.ts): the picture, and the shore
    // of the sea and lakes to match it.
    const shore = memo(
        'shore',
        () => traceShore(model, lakeCells, renderOptions.coastlineSmoothing),
        [model, lakeCells, renderOptions.coastlineSmoothing]
    )
    const terrainImage = memo(
        'terrainImage',
        () => paintTerrain(model, climate, lakeCells, renderOptions.showBiomes, shore),
        [model, climate, lakeCells, shore, renderOptions.showBiomes]
    )

    return {
        coastline,
        terrainImage,
        shore,
        flow,
        rivers,
        lakes,
        lakeCells,
        riverCells,
        climate,
        settlementSites,
        roads,
        regions,
        states,
        settlements,
        pointsOfInterest,
        provinces,
        politics,
    }
}

export type MapLayers = ReturnType<typeof layersFor>
