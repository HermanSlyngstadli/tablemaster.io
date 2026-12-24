import { defaultMapConfig, generateMap, MapConfig, MapModel, standardMapConfig } from '../../src/mapgen/generate'
import { defaultRenderOptions, RenderOptions } from '../../src/mapgen/renderOptions'
import { MapEdits } from '../../src/mapgen/politics'

/*
 * The maps the determinism check builds: a few seeds and dials, with and
 * without edits, so a change to how the map is worked out (a worker, a
 * faster algorithm) can be shown to give exactly the same maps.
 */

export type Case = {
    name: string
    config: MapConfig
    options: RenderOptions
    edits?: MapEdits
    /** Settlements kept in the library, as indexes into the generated settlements. */
    kept?: number[]
}

// Version 1 unless a case says otherwise: those fingerprints were recorded before versions existed.
const config = (seed: number, more: Partial<MapConfig> = {}): MapConfig => ({
    ...defaultMapConfig,
    generatorVersion: 1,
    seed,
    ...more,
})
const v2 = (seed: number, more: Partial<MapConfig> = {}) => config(seed, { generatorVersion: 2, ...more })

const everything: RenderOptions = {
    ...defaultRenderOptions,
    showRegions: true,
    showStates: true,
    showProvinces: true,
    showPois: true,
    showRoads: true,
    showLakes: true,
}

const busy: RenderOptions = {
    ...everything,
    peopleSeed: 123457,
    settlementCount: 90,
    stateCount: 7,
    regionCount: 8,
    riverDensity: 15,
    temperatureBias: -5,
    moistureBias: 10,
    poiCount: 25,
    coastlineSmoothing: 3,
}

const edits: MapEdits = {
    kingdoms: { '0': { name: 'Realm of Tests' }, '1': { ruler: 'N1' } },
    provinces: { '1': { kingdom: 0 }, '2': { kingdom: 99 } },
    cultures: {
        '0': {
            name: 'Hill folk',
            basis: [
                { style: 'norse', share: 7 },
                { style: 'elven', share: 3 },
            ],
        },
        '1': { style: 'dwarven' },
    },
}

export const CASES: Case[] = [
    { name: 'seed 11, defaults', config: config(11), options: defaultRenderOptions },
    { name: 'seed 4242, every layer', config: config(4242), options: everything },
    {
        name: 'seed 900001, archipelago',
        config: config(900001, { template: 'archipelago', seaLevel: 24 }),
        options: everything,
    },
    { name: 'seed 4242, busy people', config: config(4242), options: busy },
    { name: 'seed 4242, busy people, edited', config: config(4242), options: busy, edits, kept: [0, 3, 5] },
    {
        name: 'seed 77, pangea, edited',
        config: config(77, { template: 'pangea', seaLevel: 12 }),
        options: everything,
        edits,
        kept: [1],
    },
    // Saved before versions existed: no generatorVersion at all.
    { name: 'seed 11, unversioned', config: config(11, { generatorVersion: undefined }), options: defaultRenderOptions },
    { name: 'v2 seed 11, defaults', config: v2(11), options: defaultRenderOptions },
    { name: 'v2 seed 48213, every layer', config: v2(48213), options: everything },
    { name: 'v2 seed 900001, archipelago', config: v2(900001, { template: 'archipelago', seaLevel: 24 }), options: everything },
    { name: 'v2 seed 4242, busy people, edited', config: v2(4242), options: busy, edits, kept: [0, 3, 5] },
    { name: 'v2 seed 77, pangea', config: v2(77, { template: 'pangea', seaLevel: 12 }), options: everything },
    // The hand-drawn maps, remade.
    { name: 'standard makonos', config: standardMapConfig('makonos'), options: { ...everything, riverDensity: 3 } },
    { name: 'standard pirat', config: standardMapConfig('pirat'), options: { ...everything, riverDensity: 3 } },
]

export const modelFor = (c: Case): MapModel => generateMap(c.config)

// --- Fingerprints ------------------------------------------------------------------

/** A stable text form of any layer: numbers exact, maps and sets in order, functions refused. */
export function serialize(value: unknown, out: string[] = []): string[] {
    if (value === null || value === undefined) out.push(String(value))
    else if (typeof value === 'number') out.push(Object.is(value, -0) ? '-0' : String(value))
    else if (typeof value === 'string') out.push(JSON.stringify(value))
    else if (typeof value === 'boolean') out.push(String(value))
    else if (typeof value === 'function') throw new Error('A layer holds a function')
    else if (ArrayBuffer.isView(value))
        out.push(`${value.constructor.name}[${Array.from(value as Uint8Array).join(',')}]`)
    else if (Array.isArray(value)) {
        out.push('[')
        for (const v of value) serialize(v, out), out.push(',')
        out.push(']')
    } else if (value instanceof Map) {
        out.push('Map{')
        for (const [k, v] of value) serialize(k, out), out.push(':'), serialize(v, out), out.push(',')
        out.push('}')
    } else if (value instanceof Set) {
        out.push('Set{')
        for (const v of value) serialize(v, out), out.push(',')
        out.push('}')
    } else {
        out.push('{')
        for (const k of Object.keys(value as object).sort()) {
            const v = (value as Record<string, unknown>)[k]
            if (v === undefined) continue
            out.push(JSON.stringify(k), ':')
            serialize(v, out)
            out.push(',')
        }
        out.push('}')
    }
    return out
}

/** FNV-1a over the serialized text, as hex. */
export function fingerprint(value: unknown): string {
    let h1 = 0x811c9dc5
    let h2 = 0x01000193
    for (const part of serialize(value)) {
        for (let i = 0; i < part.length; i++) {
            const c = part.charCodeAt(i)
            h1 = Math.imul(h1 ^ c, 0x01000193)
            h2 = Math.imul(h2 ^ c, 0x5bd1e995) ^ (h2 >>> 13)
        }
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

/**
 * The model's fingerprint, leaving out its Delaunay helper. Version 1 leaves
 * out its version too, so it prints exactly as maps did before versions.
 */
export const modelFingerprint = (model: MapModel) => {
    const { generatorVersion, ...config } = model.config
    return fingerprint({
        graph: { ...model.graph, delaunay: undefined },
        heights: model.heights,
        config: generatorVersion === 2 ? model.config : config,
        terrain: model.terrain,
    })
}

/** Each part of the carved terrain on its own, so a change shows which stage moved. */
export const terrainFingerprints = (model: MapModel): Record<string, string> => {
    if (!model.terrain) return {}
    const t = model.terrain
    return {
        'terrain.elevation': fingerprint(t.elevation),
        'terrain.drainage': fingerprint([t.receiver, t.order]),
        'terrain.flow': fingerprint(t.flow),
        'terrain.precipitation': fingerprint(t.precipitation),
        'terrain.lakeDepth': fingerprint(t.lakeDepth),
    }
}
