// Purely cosmetic, rendering-time settings — deliberately kept out of
// MapConfig. Changing these should redraw the canvas, not rerun the terrain
// pipeline (points/graph/heightmap all stay untouched).
//
// There's no single global namingStyle dial anymore: every settlement/POI
// resolves its own style from whichever state (or, failing that, region)
// its cell belongs to — see naming.ts's resolveNamingStyle. Naming variety
// now comes from regionCount/stateCount instead of a manual style pick.
export interface RenderOptions {
    showCellBorders: boolean // faint stroke outlining each voronoi cell
    showHexGrid?: boolean // a hex grid drawn over the map, for measuring travel; the cells stay underneath
    showCoastline: boolean
    coastlineSmoothing: number // Chaikin corner-cutting iterations, 0-3
    showRivers: boolean
    riverDensity: number // % of land cells, ranked by accumulated flow, drawn as rivers — also gates lakes (same "how significant is this flow" bar)
    showLakes: boolean // pools where a river's flow has nowhere lower left to go
    showBiomes: boolean // biome coloring vs the flat elevation-band fallback
    temperatureBias: number // shifts the whole map colder/warmer, °-ish units
    moistureBias: number // shifts the whole map drier/wetter, 0-100 scale
    showSettlements: boolean
    settlementCount: number
    showRegions: boolean // cultures/peoples — independent of political borders
    regionCount: number
    showStates: boolean // kingdoms — capitals drawn from the biggest settlements
    showProvinces: boolean // regions: the pieces a kingdom is made of (see provinces.ts)
    stateCount: number
    showPois: boolean // dungeons, ruins, shrines, camps, landmarks
    poiCount: number
    showRoads: boolean // connects cities/towns via cost-weighted paths over terrain
    // Seeds the people on the map (settlements, kingdoms, cultures, places of
    // interest) apart from the land, so the People step can draw new ones
    // while the coast stays put. Left out, the land's seed is used, which is
    // how maps saved before the People step still draw the same.
    peopleSeed?: number
}

export const defaultRenderOptions: RenderOptions = {
    // The cells are what the map is made of, but it is drawn smooth over them.
    showCellBorders: false,
    showHexGrid: false,
    showCoastline: true,
    coastlineSmoothing: 2,
    showRivers: true,
    riverDensity: 8,
    showLakes: true,
    showBiomes: true,
    temperatureBias: 0,
    moistureBias: 0,
    showSettlements: true,
    settlementCount: 40,
    showRegions: false,
    regionCount: 5,
    showStates: false,
    showProvinces: false,
    stateCount: 4,
    showPois: false,
    poiCount: 15,
    showRoads: true,
}
