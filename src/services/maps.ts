import { v4 as uuid } from 'uuid'
import { Json } from '../database-generated.types'
import { supabase } from '../supabaseClient'
import { LibraryRow, NewLibraryEntry } from './library'

/*
 * Uploaded maps. Each one is an M entry in the library whose data says
 * source "upload"; the picture lives in the private `maps` bucket at
 * {campaign}/{entry}/original.webp, with a small copy at thumb.webp.
 * Pictures are shown through signed URLs, so only the campaign's owner sees them.
 */

export const MAP_BUCKET = 'maps'

export type MapLevel = 'world' | 'city' | 'building' | 'dungeon'

export const MAP_LEVELS: { value: MapLevel; label: string; hint: string }[] = [
    { value: 'world', label: 'World', hint: 'Continents, kingdoms, regions' },
    { value: 'city', label: 'City', hint: 'Towns, villages, districts' },
    { value: 'building', label: 'Building', hint: 'Houses, inns, castles' },
    { value: 'dungeon', label: 'Dungeon', hint: 'Caves, crypts, ruins' },
]

export type MapImage = { path: string; width: number; height: number }

export type UploadedMapData = {
    tool: 'map-upload'
    source: 'upload'
    level: MapLevel
    image: MapImage
    thumb: string | null
}

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp']
/** The bucket's limit, checked before upload so the message is clear. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024
/** Browsers can't encode a canvas larger than this; bigger maps are scaled to fit. */
const MAX_SIDE = 16383
const THUMB_WIDTH = 440

export const isUploadedMap = (row: Pick<LibraryRow, 'category' | 'data'>): boolean =>
    row.category === 'M' && (row.data as { source?: string } | null)?.source === 'upload'

export const readUploadedMap = (row: Pick<LibraryRow, 'data'>): UploadedMapData => row.data as unknown as UploadedMapData

export type PreparedMap = {
    original: Blob
    thumb: Blob | null
    width: number
    height: number
    /** True when the picture was larger than browsers can hold and was scaled down. */
    scaled: boolean
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
    new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't convert the picture."))), 'image/webp', quality)
    )

const draw = (bitmap: ImageBitmap, width: number, height: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error("This browser can't prepare the picture.")
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, width, height)
    return canvas
}

/** Checks the file, reads its size and converts it to WebP if that's smaller, with a thumbnail for cards. */
export const prepareMapImage = async (file: File): Promise<PreparedMap> => {
    if (!ACCEPTED_TYPES.includes(file.type)) throw new Error('Choose a PNG, JPEG or WebP picture.')
    if (file.size > MAX_UPLOAD_BYTES) throw new Error('The picture is larger than 50 MB. Save it smaller and try again.')

    let bitmap: ImageBitmap
    try {
        bitmap = await createImageBitmap(file)
    } catch {
        throw new Error("Couldn't read the picture. It may be damaged.")
    }

    try {
        const fit = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
        const width = Math.round(bitmap.width * fit)
        const height = Math.round(bitmap.height * fit)

        let original: Blob = await toBlob(draw(bitmap, width, height), 0.9)
        // Keep the file as it came when it fits and is smaller (an already compressed JPEG often is).
        if (fit === 1 && file.size < original.size) original = file
        if (original.size > MAX_UPLOAD_BYTES) throw new Error('The converted picture is larger than 50 MB. Save it smaller and try again.')

        const thumbScale = Math.min(1, THUMB_WIDTH / width)
        const thumb = await toBlob(draw(bitmap, Math.round(width * thumbScale), Math.round(height * thumbScale)), 0.8).catch(
            () => null
        )
        return { original, thumb, width, height, scaled: fit < 1 }
    } finally {
        bitmap.close()
    }
}

const extensionFor = (blob: Blob) => (blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp')

/**
 * Uploads the picture first and then saves the entry with the same id, so a
 * failed upload doesn't use up a key. If saving the entry fails, the files go.
 */
export const uploadMap = async ({
    campaignId,
    name,
    level,
    prepared,
    add,
}: {
    campaignId: string
    name: string
    level: MapLevel
    prepared: PreparedMap
    add: (entry: Omit<NewLibraryEntry, 'campaignId'>) => Promise<LibraryRow>
}): Promise<LibraryRow> => {
    const id = uuid()
    const folder = `${campaignId}/${id}`
    const originalPath = `${folder}/original.${extensionFor(prepared.original)}`
    const thumbPath = prepared.thumb ? `${folder}/thumb.webp` : null

    const storage = supabase.storage.from(MAP_BUCKET)
    const { error } = await storage.upload(originalPath, prepared.original, {
        contentType: prepared.original.type,
        upsert: false,
    })
    if (error) throw new Error(`Couldn't upload the map: ${error.message}`)

    let thumb: string | null = null
    if (thumbPath && prepared.thumb) {
        const { error: thumbError } = await storage.upload(thumbPath, prepared.thumb, { contentType: 'image/webp' })
        // The map works without a thumbnail; cards then use the map itself.
        if (!thumbError) thumb = thumbPath
    }

    const data: UploadedMapData = {
        tool: 'map-upload',
        source: 'upload',
        level,
        image: { path: originalPath, width: prepared.width, height: prepared.height },
        thumb,
    }
    const levelLabel = MAP_LEVELS.find((l) => l.value === level)?.label ?? level

    try {
        return await add({ id, category: 'M', name, tags: [levelLabel], data: data as unknown as Json })
    } catch (err) {
        await storage.remove([originalPath, ...(thumb ? [thumb] : [])]).catch(() => undefined)
        throw err
    }
}

/** Removes an uploaded map's files. Best effort: called after its entry is deleted. */
export const removeMapFiles = async (row: Pick<LibraryRow, 'data'>) => {
    const data = readUploadedMap(row)
    const paths = [data.image?.path, data.thumb].filter((p): p is string => !!p)
    if (paths.length) await supabase.storage.from(MAP_BUCKET).remove(paths)
}

// Signed URLs last an hour; reuse them for most of that so images stay cached.
const URL_LIFETIME = 60 * 60
const signed = new Map<string, { url: string; expires: number }>()

export const mapImageUrl = async (path: string): Promise<string> => {
    const cached = signed.get(path)
    if (cached && cached.expires > Date.now()) return cached.url
    const { data, error } = await supabase.storage.from(MAP_BUCKET).createSignedUrl(path, URL_LIFETIME)
    if (error || !data) throw new Error(`Couldn't load the map: ${error?.message ?? 'no address'}`)
    signed.set(path, { url: data.signedUrl, expires: Date.now() + (URL_LIFETIME - 5 * 60) * 1000 })
    return data.signedUrl
}
