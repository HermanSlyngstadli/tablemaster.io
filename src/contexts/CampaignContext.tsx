import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { Campaign, createCampaign, DEFAULT_CAMPAIGN_NAME, listCampaigns, renameCampaign } from '../services/campaigns'

/*
 * Which campaign you are working in. Signed out there is none; signed in it is
 * the one you last picked (remembered in this browser), or your first.
 * Nothing is created until something is saved: ensureCampaign() makes
 * "My campaign" the first time.
 */

const STORAGE_KEY = 'current-campaign'

type CampaignContextType = {
    campaigns: Campaign[]
    campaign: Campaign | null
    loading: boolean
    error: string | null
    selectCampaign: (id: string) => void
    /** The current campaign, creating "My campaign" first if you have none. */
    ensureCampaign: () => Promise<Campaign>
    /** Makes a campaign and switches to it. */
    addCampaign: (name: string) => Promise<Campaign>
    rename: (id: string, name: string) => Promise<Campaign>
}

const CampaignContext = createContext<CampaignContextType | undefined>(undefined)

export const useCampaign = () => {
    const context = useContext(CampaignContext)
    if (!context) throw new Error('useCampaign must be used within CampaignProvider')
    return context
}

export const CampaignProvider = ({ children }: { children: React.ReactNode }) => {
    const { user, loading: authLoading } = useAuth()
    const [campaigns, setCampaigns] = useState<Campaign[]>([])
    const [currentId, setCurrentId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY))
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    // Two saves at once must not create two "My campaign"s.
    const creating = useRef<Promise<Campaign> | null>(null)

    // Keyed on the id: Supabase hands out a new user object on every auth event
    // (start-up, token refresh), and reloading then would blank every page
    // that waits on the library.
    const userId = user?.id ?? null

    useEffect(() => {
        if (authLoading) return
        if (!userId) {
            setCampaigns([])
            setLoading(false)
            return
        }
        let cancelled = false
        setLoading(true)
        listCampaigns()
            .then((list) => {
                if (!cancelled) {
                    setCampaigns(list)
                    setError(null)
                }
            })
            .catch((err: Error) => !cancelled && setError(err.message))
            .finally(() => !cancelled && setLoading(false))
        return () => {
            cancelled = true
        }
    }, [userId, authLoading])

    const campaign = campaigns.find((c) => c.id === currentId) ?? campaigns[0] ?? null
    // ensureCampaign can be called from a callback made before the campaign
    // existed (several saves in a row); the ref always has the latest.
    const campaignRef = useRef(campaign)
    campaignRef.current = campaign

    const selectCampaign = useCallback((id: string) => {
        setCurrentId(id)
        localStorage.setItem(STORAGE_KEY, id)
    }, [])

    const ensureCampaign = useCallback(async () => {
        if (campaignRef.current) return campaignRef.current
        if (!user) throw new Error('Sign in to save to your library.')
        if (!creating.current) {
            creating.current = createCampaign(DEFAULT_CAMPAIGN_NAME)
                .then((created) => {
                    campaignRef.current = created
                    setCampaigns((list) => [...list, created])
                    selectCampaign(created.id)
                    return created
                })
                .finally(() => {
                    creating.current = null
                })
        }
        return creating.current
    }, [user, selectCampaign])

    const addCampaign = useCallback(
        async (name: string) => {
            const created = await createCampaign(name.trim() || DEFAULT_CAMPAIGN_NAME)
            setCampaigns((list) => [...list, created])
            selectCampaign(created.id)
            return created
        },
        [selectCampaign]
    )

    const rename = useCallback(async (id: string, name: string) => {
        const renamed = await renameCampaign(id, name.trim())
        setCampaigns((list) => list.map((c) => (c.id === id ? renamed : c)))
        return renamed
    }, [])

    return (
        <CampaignContext.Provider
            value={{ campaigns, campaign, loading, error, selectCampaign, ensureCampaign, addCampaign, rename }}
        >
            {children}
        </CampaignContext.Provider>
    )
}
