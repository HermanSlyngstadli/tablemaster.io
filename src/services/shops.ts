import { Database } from '../database-generated.types'
import { supabase } from '../supabaseClient'

export type Shop = Database['public']['Tables']['shop']['Row']

export type ShopFields = {
    name: string
    description: string
    location: string
    opening_hours: string
    shop_type: string
}

/** Example shops have no campaign; everyone can see them and only admins edit them. */
export const isExampleShop = (shop: Shop) => shop.campaign_id === null

/*
 * Who may manage a shop, matching the database's rules: a campaign shop is
 * only ever visible to its campaign's owner, so seeing it means owning it.
 * Example shops are for admins.
 */
export const canManageShop = (shop: Shop, isAdmin: boolean) => !isExampleShop(shop) || isAdmin

/** A shop and its S library entry, made together in one transaction. */
export const createCampaignShop = async (campaignId: string, fields: ShopFields) => {
    const { data, error } = await supabase.rpc('create_campaign_shop', {
        p_campaign_id: campaignId,
        p_name: fields.name,
        p_description: fields.description,
        p_location: fields.location,
        p_opening_hours: fields.opening_hours,
        p_shop_type: fields.shop_type,
    })
    if (error) throw new Error(error.message)
    return data as Shop
}

/** The shop that belongs to an S library entry, if any. */
export const getShopIdForEntry = async (libraryEntryId: string) => {
    const { data, error } = await supabase.from('shop').select('id').eq('library_entry_id', libraryEntryId).maybeSingle()
    if (error) throw new Error(error.message)
    return data?.id ?? null
}
