import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useCampaign } from './CampaignContext'
import { createEntry, deleteEntry, LibraryEntryChanges, LibraryRow, listEntries, NewLibraryEntry, updateEntry } from '../services/library'
import { KeyCategory, keyCode } from '../components/keys/keys'
import { isUploadedMap, removeMapFiles } from '../services/maps'

/*
 * The current campaign's library, shared by the docked panel, the library
 * pages and (from step 7) the tools that save into it, so a save shows up
 * everywhere at once.
 */

type LibraryContextType = {
    entries: LibraryRow[]
    loading: boolean
    error: string | null
    /** By key code, such as "N12". */
    findByCode: (code: string) => LibraryRow | undefined
    /** Saves into the current campaign, creating "My campaign" first if needed. */
    add: (entry: Omit<NewLibraryEntry, 'campaignId'>) => Promise<LibraryRow>
    update: (id: string, changes: LibraryEntryChanges) => Promise<LibraryRow>
    remove: (id: string) => Promise<void>
    reload: () => Promise<void>
}

const LibraryContext = createContext<LibraryContextType | undefined>(undefined)

export const useLibrary = () => {
    const context = useContext(LibraryContext)
    if (!context) throw new Error('useLibrary must be used within LibraryProvider')
    return context
}

const byKey = (a: LibraryRow, b: LibraryRow) =>
    a.category === b.category ? a.number - b.number : a.category.localeCompare(b.category)

export const LibraryProvider = ({ children }: { children: React.ReactNode }) => {
    const { campaign, ensureCampaign, loading: campaignLoading } = useCampaign()
    const [entries, setEntries] = useState<LibraryRow[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const campaignId = campaign?.id ?? null

    const reload = useCallback(async () => {
        if (!campaignId) {
            setEntries([])
            return
        }
        setEntries(await listEntries(campaignId))
    }, [campaignId])

    useEffect(() => {
        if (campaignLoading) return
        let cancelled = false
        setLoading(true)
        const load = campaignId ? listEntries(campaignId) : Promise.resolve([])
        load.then(
            (rows) => {
                if (cancelled) return
                // Keep rows saved while this was loading (the first save creates
                // the campaign, which starts this load, and more saves may follow).
                setEntries((current) => {
                    const ids = new Set(rows.map((r) => r.id))
                    const savedMeanwhile = current.filter((e) => e.campaign_id === campaignId && !ids.has(e.id))
                    return [...rows, ...savedMeanwhile].sort(byKey)
                })
                setError(null)
                setLoading(false)
            },
            (err: Error) => {
                if (cancelled) return
                setError(err.message)
                setLoading(false)
            }
        )
        return () => {
            cancelled = true
        }
    }, [campaignId, campaignLoading])

    const add = useCallback(
        async (entry: Omit<NewLibraryEntry, 'campaignId'>) => {
            const target = await ensureCampaign()
            const row = await createEntry({ ...entry, campaignId: target.id })
            // If the campaign was just created, the effect above loads it; otherwise add in place.
            setEntries((list) => (list.some((e) => e.id === row.id) ? list : [...list, row].sort(byKey)))
            return row
        },
        [ensureCampaign]
    )

    const update = useCallback(async (id: string, changes: LibraryEntryChanges) => {
        const row = await updateEntry(id, changes)
        setEntries((list) => list.map((e) => (e.id === id ? row : e)))
        return row
    }, [])

    const remove = useCallback(
        async (id: string) => {
            const row = entries.find((e) => e.id === id)
            await deleteEntry(id)
            setEntries((list) => list.filter((e) => e.id !== id))
            // An uploaded map's picture goes with it. If that fails the file is
            // only unreachable clutter: nothing points at it any more.
            if (row && isUploadedMap(row)) await removeMapFiles(row).catch(() => undefined)
        },
        [entries]
    )

    const findByCode = useCallback(
        (code: string) =>
            entries.find((e) => keyCode({ category: e.category as KeyCategory, number: e.number }) === code.toUpperCase()),
        [entries]
    )

    const value = useMemo(
        () => ({ entries, loading: loading || campaignLoading, error, findByCode, add, update, remove, reload }),
        [entries, loading, campaignLoading, error, findByCode, add, update, remove, reload]
    )

    return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
}
