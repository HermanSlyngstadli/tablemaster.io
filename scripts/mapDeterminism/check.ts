import { readFileSync, writeFileSync } from 'fs'
import { createLayerPipeline, MapLayers } from '../../src/mapgen/layers'
import { MapModel } from '../../src/mapgen/generate'
import { Case, CASES, fingerprint, modelFor, modelFingerprint, terrainFingerprints } from './cases'

/*
 * Checks that every map stage gives exactly what it gave when the
 * fingerprints were recorded: `npm run check:map`. With --write it records
 * them again, for a change that's meant to change the maps.
 *
 * Each case is worked out fresh, then again through one pipeline that has
 * already done all the other cases, so a stage remembered when it should
 * have been redone shows up too.
 */

const FILE = 'scripts/mapDeterminism/fingerprints.json'
type Prints = Record<string, Record<string, string>>

const keptCells = (c: Case, layers: MapLayers) => new Set((c.kept ?? []).map((i) => layers.settlementSites[i].cell))

function run(c: Case, pipeline = createLayerPipeline(), model: MapModel = modelFor(c)) {
    const plain = pipeline(model, c.options, {}, new Set())
    const layers = pipeline(model, c.options, c.edits ?? {}, keptCells(c, plain))
    const row: Record<string, string> = { model: modelFingerprint(model), ...terrainFingerprints(model) }
    for (const [key, value] of Object.entries(layers)) row[key] = fingerprint(value)
    return row
}

const fresh: Prints = {}
for (const c of CASES) fresh[c.name] = run(c)

if (process.argv.includes('--write')) {
    writeFileSync(FILE, JSON.stringify(fresh, null, 4) + '\n')
    console.log(`Recorded ${CASES.length} maps.`)
    process.exit(0)
}

const recorded: Prints = JSON.parse(readFileSync(FILE, 'utf8'))
const problems: string[] = []
const compare = (label: string, got: Prints) => {
    for (const c of CASES) {
        const want = recorded[c.name]
        if (!want) {
            problems.push(`${c.name}: no fingerprints recorded`)
            continue
        }
        for (const key of new Set([...Object.keys(want), ...Object.keys(got[c.name])]))
            if (want[key] !== got[c.name][key]) problems.push(`${label} ${c.name}: ${key} changed`)
    }
}
compare('fresh', fresh)

// One pipeline through every case, forwards and back, sharing a model where the land is the same.
const shared = createLayerPipeline()
const models = new Map<string, MapModel>()
const cached: Prints = {}
for (const c of [...CASES, ...[...CASES].reverse()]) {
    const key = JSON.stringify(c.config)
    if (!models.has(key)) models.set(key, modelFor(c))
    cached[c.name] = run(c, shared, models.get(key))
}
compare('cached', cached)

if (problems.length) {
    console.error(problems.join('\n'))
    process.exit(1)
}
console.log(`All ${CASES.length} maps match, fresh and cached.`)
