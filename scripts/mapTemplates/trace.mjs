/*
 * Traces the hand-drawn Makonos and Pirat maps into the land templates the
 * generator builds their Voronoi versions from (src/mapgen/standardMaps).
 * Run on macOS, which converts the images with sips:
 *
 *     node scripts/mapTemplates/trace.mjs
 *
 * Each map becomes a grid of bytes: bit 0 land, bit 1 lake, bit 2 river,
 * bits 3-7 how mountainous (0-31), run-length encoded as base64. What is
 * read from each drawing:
 *   Makonos: the sea is the wide blue water reaching the edge; blue inside
 *     the land is rivers or (where wide) lakes; mountains are dense ink.
 *   Pirat: the sea is the warm parchment around the coloured land, and the
 *     pale inlet in the south-east; rivers are thin white lines. Its hatched
 *     mountains can't be told from text by colour, so they're outlined by
 *     hand below, in the image's pixels at 1200 wide.
 */
import { execFileSync } from 'child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const root = new URL('../../', import.meta.url).pathname
const work = mkdtempSync(join(tmpdir(), 'map-trace-'))

function load(image, width, height) {
    const out = join(work, 'image.bmp')
    execFileSync(
        'sips',
        ['-s', 'format', 'bmp', '-z', String(height), String(width), join(root, image), '--out', out],
        { stdio: 'ignore' }
    )
    const b = readFileSync(out)
    const off = b.readUInt32LE(10),
        w = b.readInt32LE(18),
        h0 = b.readInt32LE(22),
        bytes = b.readUInt16LE(28) / 8
    const h = Math.abs(h0),
        row = Math.ceil((w * bytes) / 4) * 4
    const rgb = new Uint8Array(w * h * 3)
    for (let y = 0; y < h; y++) {
        const sy = h0 > 0 ? h - 1 - y : y
        for (let x = 0; x < w; x++) {
            const o = off + sy * row + x * bytes
            rgb[(y * w + x) * 3] = b[o + 2]
            rgb[(y * w + x) * 3 + 1] = b[o + 1]
            rgb[(y * w + x) * 3 + 2] = b[o]
        }
    }
    return { w, h, rgb }
}

/** The mean of a field over a square window, from a summed-area table. */
function boxMean(f, w, h, rad) {
    const S = new Float64Array((w + 1) * (h + 1))
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
            S[(y + 1) * (w + 1) + x + 1] =
                f[y * w + x] + S[y * (w + 1) + x + 1] + S[(y + 1) * (w + 1) + x] - S[y * (w + 1) + x]
    const out = new Float32Array(w * h)
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const x0 = Math.max(0, x - rad),
                y0 = Math.max(0, y - rad)
            const x1 = Math.min(w, x + rad + 1),
                y1 = Math.min(h, y + rad + 1)
            out[y * w + x] =
                (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) /
                ((x1 - x0) * (y1 - y0))
        }
    return out
}

/** Pixels of `inside` reachable from `start` (or from the border, if none). */
function flood(inside, w, h, starts) {
    const reached = new Uint8Array(w * h)
    const stack = []
    for (const i of starts) if (inside[i] && !reached[i]) (reached[i] = 1), stack.push(i)
    while (stack.length) {
        const i = stack.pop(),
            x = i % w,
            y = (i / w) | 0
        for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ]) {
            const nx = x + dx,
                ny = y + dy
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
            const j = ny * w + nx
            if (inside[j] && !reached[j]) (reached[j] = 1), stack.push(j)
        }
    }
    return reached
}
const border = (w, h) => {
    const out = []
    for (let x = 0; x < w; x++) out.push(x, (h - 1) * w + x)
    for (let y = 0; y < h; y++) out.push(y * w, y * w + w - 1)
    return out
}

function traceMakonos() {
    const { w, h, rgb } = load('src/assets/makonos.png', 600, 600)
    const N = w * h
    const water = new Uint8Array(N),
        ink = new Uint8Array(N)
    for (let i = 0; i < N; i++) {
        const r = rgb[i * 3],
            g = rgb[i * 3 + 1],
            b = rgb[i * 3 + 2]
        water[i] = b - r > 12 ? 1 : 0
        ink[i] = !water[i] && (r + g + b) / 3 < 175 ? 1 : 0
    }
    const wideShare = boxMean(water, w, h, 5)
    const wide = wideShare.map((v) => (v > 0.6 ? 1 : 0))
    const sea = flood(wide, w, h, border(w, h))
    const seaNear = boxMean(sea, w, h, 3)
    const land = new Uint8Array(N),
        lake = new Uint8Array(N),
        river = new Uint8Array(N)
    for (let i = 0; i < N; i++) {
        land[i] = sea[i] || (seaNear[i] > 0.35 && water[i]) ? 0 : 1
        lake[i] = land[i] && wide[i] ? 1 : 0
        river[i] = land[i] && water[i] && !lake[i] ? 1 : 0
    }
    dropSmall(river, w, h, 40)
    const inkShare = boxMean(ink, w, h, 14)
    const mountain = new Float32Array(N)
    for (let i = 0; i < N; i++) mountain[i] = land[i] ? Math.min(1, Math.max(0, (inkShare[i] - 0.13) / 0.15)) : 0
    return { w, h, land, lake, river, mountain }
}

// Pirat's hatched mountains and hills, outlined by hand (x, y at 1200 x 614), with their strength.
const PIRAT_MOUNTAINS = [
    // The north-west massif around Villitor and Asta Gryl.
    [
        1,
        [
            [330, 100],
            [385, 90],
            [420, 115],
            [425, 160],
            [420, 240],
            [450, 300],
            [420, 345],
            [380, 360],
            [320, 395],
            [260, 385],
            [215, 370],
            [185, 300],
            [190, 200],
            [210, 150],
            [270, 120],
        ],
    ],
    // The grey ranges of the south and south-west: Lyrion, Khand'a'kuun, Khand'o'khara, Khand'o'kell.
    [
        0.9,
        [
            [0, 335],
            [60, 345],
            [110, 330],
            [170, 335],
            [200, 390],
            [240, 440],
            [290, 470],
            [330, 500],
            [400, 520],
            [470, 525],
            [540, 560],
            [620, 565],
            [700, 560],
            [740, 580],
            [745, 614],
            [0, 614],
        ],
    ],
    // The range south of Burrevalla: Mallerand, Trasthal, Syv Skrønt, Vulin.
    [
        0.85,
        [
            [850, 205],
            [910, 200],
            [965, 215],
            [950, 260],
            [910, 280],
            [910, 340],
            [880, 380],
            [880, 440],
            [860, 480],
            [810, 490],
            [760, 470],
            [740, 420],
            [750, 360],
            [780, 300],
            [820, 270],
        ],
    ],
    // Hills by Fatagrav and Mørderens Mjød.
    [
        0.5,
        [
            [950, 300],
            [1000, 290],
            [1030, 330],
            [1010, 380],
            [960, 390],
            [930, 350],
        ],
    ],
    // Hills by Vindelvy.
    [
        0.45,
        [
            [560, 380],
            [700, 370],
            [720, 450],
            [640, 480],
            [560, 470],
        ],
    ],
    // The east coast by Sarto and Transobra.
    [
        0.7,
        [
            [1125, 300],
            [1200, 290],
            [1200, 480],
            [1140, 470],
            [1125, 400],
        ],
    ],
    // Kapp Lei.
    [
        0.6,
        [
            [1085, 120],
            [1140, 110],
            [1145, 200],
            [1100, 210],
        ],
    ],
]

function insidePolygon(x, y, poly) {
    let inside = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i],
            [xj, yj] = poly[j]
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
}

function tracePirat() {
    const { w, h, rgb } = load('src/assets/pirate.jpeg', 1200, 614)
    const N = w * h
    const R = new Float32Array(N),
        G = new Float32Array(N),
        B = new Float32Array(N)
    for (let i = 0; i < N; i++) (R[i] = rgb[i * 3]), (G[i] = rgb[i * 3 + 1]), (B[i] = rgb[i * 3 + 2])
    const r = boxMean(R, w, h, 7),
        g = boxMean(G, w, h, 7),
        b = boxMean(B, w, h, 7)
    // Parchment scores 0.40 or more on (red - blue) / brightness, the land 0.35 or less.
    const landish = new Uint8Array(N)
    // The pale inlet by Simlien is sea too: its mouth is off the drawing's edge.
    const inlet = []
    for (let i = 0; i < N; i++) {
        const lum = (r[i] + g[i] + b[i]) / 3
        const pale = lum > 226 && (r[i] - b[i]) / lum < 0.2
        if (pale) inlet.push(i)
        landish[i] = !pale && (r[i] - b[i]) / lum < 0.375 ? 1 : 0
    }
    const mainland = flood(landish, w, h, [((h * 0.6) | 0) * w + ((w * 0.5) | 0)])
    const sea = flood(
        mainland.map((v) => 1 - v),
        w,
        h,
        [...border(w, h), ...inlet]
    )
    const land = sea.map((v) => 1 - v)
    const white = new Uint8Array(N)
    for (let i = 0; i < N; i++) {
        const l = (rgb[i * 3] + rgb[i * 3 + 1] + rgb[i * 3 + 2]) / 3
        white[i] = l > 232 && rgb[i * 3] - rgb[i * 3 + 2] < 48 ? 1 : 0
    }
    const wideWhite = boxMean(white, w, h, 6)
    const river = new Uint8Array(N),
        lake = new Uint8Array(N)
    for (let i = 0; i < N; i++) river[i] = land[i] && white[i] && wideWhite[i] < 0.5 ? 1 : 0
    dropSmall(river, w, h, 60)
    const mountain = new Float32Array(N)
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            if (!land[y * w + x]) continue
            for (const [strength, poly] of PIRAT_MOUNTAINS)
                if (insidePolygon(x, y, poly)) mountain[y * w + x] = Math.max(mountain[y * w + x], strength)
        }
    // Soften the outlines' edges.
    const soft = boxMean(mountain, w, h, 12)
    for (let i = 0; i < N; i++) mountain[i] = land[i] ? soft[i] : 0
    return { w, h, land, lake, river, mountain }
}

/** Clears the pieces of a mask smaller than `min` pixels: stray strokes, letters. */
function dropSmall(mask, w, h, min) {
    const seen = new Uint8Array(w * h)
    for (let s = 0; s < w * h; s++) {
        if (!mask[s] || seen[s]) continue
        const piece = [s]
        seen[s] = 1
        for (let k = 0; k < piece.length; k++) {
            const i = piece[k],
                x = i % w,
                y = (i / w) | 0
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = x + dx,
                        ny = y + dy
                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
                    const j = ny * w + nx
                    if (mask[j] && !seen[j]) (seen[j] = 1), piece.push(j)
                }
        }
        if (piece.length < min) for (const i of piece) mask[i] = 0
    }
    return mask
}

/** Averages a trace into a grid of cols x rows and run-length encodes it. */
function encode({ w, h, land, lake, river, mountain }, cols, rows) {
    const bytes = new Uint8Array(cols * rows)
    for (let gy = 0; gy < rows; gy++)
        for (let gx = 0; gx < cols; gx++) {
            const x0 = Math.floor((gx * w) / cols),
                x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * w) / cols))
            const y0 = Math.floor((gy * h) / rows),
                y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * h) / rows))
            let l = 0,
                k = 0,
                rv = 0,
                m = 0,
                n = 0
            for (let y = y0; y < y1; y++)
                for (let x = x0; x < x1; x++) {
                    const i = y * w + x
                    ;(l += land[i]), (k += lake[i]), (rv += river[i]), (m += mountain[i]), n++
                }
            const isLand = l / n >= 0.5
            const isLake = isLand && k / n >= 0.5
            const isRiver = isLand && !isLake && rv > 0
            const mountainLevel = Math.round(Math.min(1, m / n) * 31)
            bytes[gy * cols + gx] = (isLand ? 1 : 0) | (isLake ? 2 : 0) | (isRiver ? 4 : 0) | (mountainLevel << 3)
        }
    const runs = []
    for (let i = 0; i < bytes.length; ) {
        let n = 1
        while (i + n < bytes.length && bytes[i + n] === bytes[i] && n < 255) n++
        runs.push(bytes[i], n)
        i += n
    }
    return Buffer.from(runs).toString('base64')
}

function write(name, trace, cols, rows) {
    const data = encode(trace, cols, rows)
    const file = join(root, 'src/mapgen/standardMaps', `${name}Trace.ts`)
    writeFileSync(
        file,
        `// Made by scripts/mapTemplates/trace.mjs from the hand-drawn map; don't edit by hand.\n` +
            `export const ${name}Trace = {\n    cols: ${cols},\n    rows: ${rows},\n    data: '${data}',\n}\n`
    )
    console.log(`${name}: ${cols} x ${rows}, ${data.length} characters`)
}

write('makonos', traceMakonos(), 240, 240)
write('pirat', tracePirat(), 400, 205)
