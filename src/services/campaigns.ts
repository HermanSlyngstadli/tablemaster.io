import { Database } from '../database-generated.types'
import { supabase } from '../supabaseClient'

export type Campaign = Database['public']['Tables']['campaign']['Row']

export const DEFAULT_CAMPAIGN_NAME = 'My campaign'

/** The signed-in user's campaigns, oldest first. The database only returns your own. */
export const listCampaigns = async (): Promise<Campaign[]> => {
    const { data, error } = await supabase.from('campaign').select('*').order('created_at')
    if (error) throw new Error(`Couldn't load your campaigns: ${error.message}`)
    return data
}

/** owner_id is filled in by the database from the signed-in user. */
export const createCampaign = async (name: string): Promise<Campaign> => {
    const { data, error } = await supabase.from('campaign').insert({ name }).select().single()
    if (error) throw new Error(`Couldn't create the campaign: ${error.message}`)
    return data
}

export const renameCampaign = async (id: string, name: string): Promise<Campaign> => {
    const { data, error } = await supabase.from('campaign').update({ name }).eq('id', id).select().single()
    if (error) throw new Error(`Couldn't rename the campaign: ${error.message}`)
    return data
}
