import { createRng, Rng, randomSeed } from './rng'
import { generateJitteredPoints, relaxPoints, Point } from './points'
import { buildGraph, CellGraph } from './graph'
import { applyTemplate, Heights, TemplateName } from './heightmap'
import { buildTerrain, TerrainGrid } from './erosion'
import { heightsFromStandard, standardTerrainGuide, STANDARD_MAPS, StandardMapName } from './standardMaps'

/*
 * Which way the land is made. A map is rebuilt from its seed every time it
 * opens, so changing how land is made would quietly change every saved
 * world: each way gets a number, and a map keeps the one it was made with.
 *
 * 1: smooth hills on the cells, rivers laid on top (maps saved before the
 *    field existed, which have no generatorVersion).
 * 2: the land carved by water on a fine grid, rivers as networks with
 *    deltas, rain carried by the wind (erosion.ts).
 */
export type GeneratorVersion = 1 | 2
export const LATEST_GENERATOR: GeneratorVersion = 2

export const generatorVersionOf = (config: Pick<MapConfig, 'generatorVersion'>): GeneratorVersion =>
    config.generatorVersion ?? 1

// The full set of dials. Every generation stage reads only from this object,
// so regenerating is just "call generateMap with a new config" — no hidden
// state anywhere else.
export interface MapConfig {
    seed: number
    width: number
    height: number
    cellCount: number
    relaxIterations: number
    seaLevel: number
    template: TemplateName
    /** Left out on maps saved before there were versions, which are version 1. */
    generatorVersion?: GeneratorVersion
    /** A hand-drawn map remade: its land comes from the drawing, not the template. Version 2 only. */
    standard?: StandardMapName
}

/** How far from the equator the map's top and bottom lie (0 equator, 1 pole); a whole world unless it's a region. */
export const latitudesOf = (config: Pick<MapConfig, 'standard'>): [number, number] | undefined =>
    config.standard ? STANDARD_MAPS[config.standard].latitudes : undefined

/** A standard map's config: always the same map. */
export function standardMapConfig(name: StandardMapName): MapConfig {
    const map = STANDARD_MAPS[name]
    return {
        seed: map.seed,
        width: map.width,
        height: map.height,
        cellCount: map.cellCount,
        relaxIterations: 2,
        seaLevel: 20,
        template: 'continents',
        generatorVersion: 2,
        standard: name,
    }
}

// 2:1 width:height — the map is meant to read as a whole planet, and an
// equirectangular projection of a sphere (360° of longitude vs 180° of
// latitude) is exactly 2:1. Height stays 800 so the existing vertical
// (latitude/pole) tuning — climate, mask falloff — is untouched.
export const defaultMapConfig: MapConfig = {
    seed: randomSeed(),
    width: 1600,
    height: 800,
    cellCount: 10000,
    relaxIterations: 2,
    seaLevel: 20,
    template: 'continents',
    generatorVersion: LATEST_GENERATOR,
}

export interface MapModel {
    graph: CellGraph
    heights: Heights
    config: MapConfig
    /** Version 2: the fine grid the land was carved on. */
    terrain?: TerrainGrid
}

export function generateMap(config: MapConfig): MapModel {
    const rng: Rng = createRng(config.seed)

    let points: Point[] = generateJitteredPoints(config.width, config.height, config.cellCount, rng)
    if (config.relaxIterations > 0) {
        points = relaxPoints(points, config.width, config.height, config.relaxIterations)
    }

    const graph = buildGraph(points, config.width, config.height)
    if (config.standard) {
        const heights = heightsFromStandard(config.standard, graph, config.seaLevel, rng)
        const carved = buildTerrain(graph, heights, config.seaLevel, config.seed, standardTerrainGuide(config.standard))
        return { graph, heights: carved.heights, config, terrain: carved.terrain }
    }

    const heights = applyTemplate(config.template, graph, rng)
    if (generatorVersionOf(config) === 1) return { graph, heights, config }

    const carved = buildTerrain(graph, heights, config.seaLevel, config.seed)
    return { graph, heights: carved.heights, config, terrain: carved.terrain }
}
