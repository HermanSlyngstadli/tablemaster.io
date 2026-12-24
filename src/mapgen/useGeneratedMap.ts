import { useEffect, useRef, useState } from 'react'
import { Delaunay } from 'd3-delaunay'
import { generateMap, MapConfig, MapModel } from './generate'
import { createLayerPipeline, MapLayers } from './layers'
import { RenderOptions } from './renderOptions'
import { MapEdits } from './politics'
import type { MapRequest, MapResponse, SentModel, TileRequest } from './mapWorker'
import { paintRegion, TerrainImage, TerrainRegion } from './terrainImage'

/*
 * The map for a set of dials, worked out in a worker (mapWorker.ts) so the
 * page stays responsive while it's made. Until the new map arrives the last
 * one stays on screen, with `generating` set; answers to requests that have
 * since been replaced are never shown.
 *
 * The first map is made right here, so the page has one to draw at once.
 */

export type GeneratedMap = {
    model: MapModel
    layers: MapLayers
    /** The options this map was made with, which may trail the ones asked for. */
    options: RenderOptions
    generating: boolean
    /**
     * Paints part of the shown map sharper, in the worker. Resolves with
     * null if the map changes first; a newer request replaces an older one.
     */
    paintTile: (region: TerrainRegion) => Promise<TerrainImage | null>
}

type Inputs = { config: MapConfig; options: RenderOptions; edits: MapEdits; keptCells: ReadonlySet<number> }

const request = (id: number, inputs: Inputs, warm = false): MapRequest => ({
    id,
    config: inputs.config,
    options: inputs.options,
    edits: inputs.edits,
    kept: [...inputs.keptCells],
    warm,
})

/** Gives a model from the worker back its Delaunay helper, built the first time it's asked for. */
const received = (sent: SentModel): MapModel => {
    let delaunay: MapModel['graph']['delaunay'] | null = null
    const graph = { ...sent.graph } as MapModel['graph']
    Object.defineProperty(graph, 'delaunay', {
        get: () => (delaunay ??= Delaunay.from(graph.points)),
        enumerable: true,
    })
    return { ...sent, graph }
}

const makeHere = (inputs: Inputs) => {
    const model = generateMap(inputs.config)
    const layers = createLayerPipeline()(model, inputs.options, inputs.edits, inputs.keptCells)
    return { model, layers }
}

export function useGeneratedMap(
    config: MapConfig,
    options: RenderOptions,
    edits: MapEdits,
    keptCells: ReadonlySet<number>
): GeneratedMap {
    const inputs: Inputs = { config, options, edits, keptCells }
    const latest = useRef(inputs)
    latest.current = inputs

    // What the page holds: the worker sends only what changed, onto this.
    const store = useRef<{ model: MapModel; layers: MapLayers } | null>(null)
    const [shown, setShown] = useState(() => {
        store.current = makeHere(inputs)
        return { ...store.current, options, generating: false }
    })

    const worker = useRef<Worker | null>(null)
    const tile = useRef<{ id: number; resolve: (image: TerrainImage | null) => void } | null>(null)
    const tileCount = useRef(0)
    const asked = useRef({ id: 0, inputs })
    const shownId = useRef(0)

    useEffect(() => {
        const w = new Worker(new URL('./mapWorker.ts', import.meta.url), { type: 'module' })
        worker.current = w
        w.onmessage = (e: MessageEvent<MapResponse>) => {
            const answer = e.data
            if ('tileId' in answer) {
                const waiting = tile.current
                if (!waiting || waiting.id !== answer.tileId) return
                tile.current = null
                waiting.resolve(answer.forId === shownId.current ? answer.image : null)
                return
            }
            const current = asked.current
            if ('error' in answer) {
                // Not expected; make the map here rather than leave an old one up.
                console.error('Map worker:', answer.error)
                if (answer.id !== current.id) return
                store.current = makeHere(current.inputs)
                shownId.current = current.id
                setShown({ ...store.current, options: current.inputs.options, generating: false })
                return
            }
            // Every answer is applied, since the next one only says what changed since it.
            const held = store.current
            if (!held) return
            store.current = {
                model: answer.model ? received(answer.model) : held.model,
                layers: { ...held.layers, ...answer.layers },
            }
            if (answer.id !== current.id) return
            shownId.current = current.id
            setShown({ ...store.current, options: current.inputs.options, generating: false })
        }
        // Have it make the map already on screen, so the next change is quick; if
        // one was still being made (a worker started again), ask for all of it.
        w.postMessage(request(asked.current.id, asked.current.inputs, shownId.current === asked.current.id))
        return () => {
            w.terminate()
            worker.current = null
            tile.current?.resolve(null)
            tile.current = null
        }
    }, [])

    useEffect(() => {
        const now = latest.current
        const last = asked.current.inputs
        if (
            now.config === last.config &&
            now.options === last.options &&
            now.edits === last.edits &&
            now.keptCells === last.keptCells
        )
            return
        const id = asked.current.id + 1
        asked.current = { id, inputs: now }
        if (worker.current) {
            worker.current.postMessage(request(id, now))
            setShown((s) => (s.generating ? s : { ...s, generating: true }))
        } else {
            store.current = makeHere(now)
            shownId.current = id
            setShown({ ...store.current, options: now.options, generating: false })
        }
    }, [config, options, edits, keptCells])

    const paintTile = useRef((region: TerrainRegion): Promise<TerrainImage | null> => {
        tile.current?.resolve(null)
        const w = worker.current
        const held = store.current
        if (!w) {
            // No worker (it failed to start): paint here.
            if (!held) return Promise.resolve(null)
            const { model, layers } = held
            return Promise.resolve(
                paintRegion(model, layers.climate, layers.lakeCells, asked.current.inputs.options.showBiomes, layers.shore, region)
            )
        }
        return new Promise((resolve) => {
            const id = ++tileCount.current
            tile.current = { id, resolve }
            const message: TileRequest = { kind: 'tile', tileId: id, forId: shownId.current, region }
            w.postMessage(message)
        })
    }).current

    return { ...shown, paintTile }
}
