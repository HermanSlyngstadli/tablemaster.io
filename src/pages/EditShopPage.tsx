import React, { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import styled from 'styled-components'
import { Textfield, Textarea, Field, Label } from '@digdir/designsystemet-react'
import { getShop } from '../services/getShop'
import { updateShop } from '../services/updateShop'
import { createShop } from '../services/createShop'
import { canManageShop, createCampaignShop, isExampleShop, Shop, ShopFields } from '../services/shops'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel } from '../components/Panel'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'

const Form = styled.form`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
`

const ButtonGroup = styled.div`
    display: flex;
    gap: var(--tm-space-sm);
    flex-wrap: wrap;
`

const FormPanel = styled(Panel)`
    max-width: 720px;
`

const EMPTY: ShopFields = { name: '', location: '', shop_type: '', description: '', opening_hours: '' }

/*
 * New shop (/shop/new) or edit (/shop/:id/edit). A new shop goes into the
 * current campaign and gets the next S key; admins can make an example shop
 * instead with /shop/new?example=1.
 */
export const EditShopPage = () => {
    const { shopId } = useParams<{ shopId?: string }>()
    const [searchParams] = useSearchParams()
    const navigate = useNavigate()
    const { isAdmin } = useAuth()
    const { campaign, ensureCampaign } = useCampaign()
    const library = useLibrary()

    const isNewShop = !shopId
    const newExample = isNewShop && isAdmin && searchParams.get('example') === '1'

    const [shop, setShop] = useState<Shop | null>(null)
    const [loading, setLoading] = useState(!isNewShop)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [formData, setFormData] = useState<ShopFields>(EMPTY)

    useEffect(() => {
        if (isNewShop) return
        const fetchShop = async () => {
            try {
                const shops = await getShop(shopId)
                if (shops.length === 0) {
                    setError("This shop doesn't exist, or it has been removed.")
                    return
                }
                const found = shops[0]
                setShop(found)
                setFormData({
                    name: found.name || '',
                    location: found.location || '',
                    shop_type: found.shop_type || '',
                    description: found.description || '',
                    opening_hours: found.opening_hours || '',
                })
            } catch (err) {
                setError("Couldn't load this shop. Check your connection and reload the page.")
                console.error(err)
            } finally {
                setLoading(false)
            }
        }
        fetchShop()
    }, [shopId, isNewShop])

    // Campaign shops are in the library, where every entry needs a name.
    const example = newExample || (shop !== null && isExampleShop(shop))
    const nameRequired = !example

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (nameRequired && !formData.name.trim()) {
            setError('Give the shop a name. It is how the shop shows up in your library.')
            return
        }

        setSaving(true)
        setError(null)

        const fields = {
            name: formData.name.trim() || null,
            location: formData.location.trim() || null,
            shop_type: formData.shop_type.trim() || null,
            description: formData.description.trim() || null,
            opening_hours: formData.opening_hours.trim() || null,
        }

        try {
            if (newExample) {
                const created = await createShop(fields)
                navigate(`/shop/${created.id}/manage`)
            } else if (isNewShop) {
                const target = await ensureCampaign()
                const created = await createCampaignShop(target.id, formData)
                // The S entry was made in the database; fetch it into the library.
                await library.reload()
                navigate(`/shop/${created.id}/manage`)
            } else if (shop) {
                await updateShop(shop.id, fields)
                // The database renames the S entry to match.
                if (shop.library_entry_id) await library.reload()
                navigate(`/shop/${shop.id}/manage`)
            }
        } catch (err) {
            setError(`${isNewShop ? "Couldn't create the shop" : "Couldn't save the shop"}: ${(err as Error).message}`)
            console.error(err)
        } finally {
            setSaving(false)
        }
    }

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target
        setFormData((prev) => ({ ...prev, [name]: value }))
    }

    const back = shop
        ? { to: `/shop/${shop.id}/manage`, label: shop.name || 'Shop' }
        : newExample
        ? { to: '/admin', label: 'Example shops' }
        : { to: '/shop', label: 'All shops' }

    if (loading) {
        return (
            <WorkArea>
                <StatusMessage role="status">Loading shop…</StatusMessage>
            </WorkArea>
        )
    }

    if (!isNewShop && !shop) {
        return (
            <WorkArea>
                <PageHeader title="Edit shop" back={back} />
                <Notice tone="error">{error}</Notice>
            </WorkArea>
        )
    }

    if (shop && !canManageShop(shop, isAdmin)) {
        return (
            <WorkArea>
                <PageHeader title="Edit shop" back={back} />
                <Notice tone="error">This is an example shop, and only admins can change it.</Notice>
            </WorkArea>
        )
    }

    const description = newExample
        ? 'An example shop that everyone sees, signed in or not.'
        : isNewShop
        ? `The shop is saved in ${campaign?.name ?? 'your campaign'} and gets the next shop key, such as S3.`
        : undefined

    return (
        <WorkArea>
            <PageHeader
                title={newExample ? 'New example shop' : isNewShop ? 'New shop' : 'Edit shop'}
                description={description}
                back={back}
            />
            <FormPanel>
                <Form onSubmit={handleSubmit} noValidate>
                    <Textfield
                        label="Name"
                        id="name"
                        name="name"
                        value={formData.name}
                        onChange={(e) => handleChange(e as React.ChangeEvent<HTMLInputElement>)}
                        placeholder="The Gilded Cauldron"
                        required={nameRequired}
                        aria-required={nameRequired}
                    />

                    <Textfield
                        label="Location"
                        id="location"
                        name="location"
                        value={formData.location}
                        onChange={(e) => handleChange(e as React.ChangeEvent<HTMLInputElement>)}
                        placeholder="Harbour Street, Sunnivik"
                    />

                    <Textfield
                        label="Shop type"
                        description={example ? undefined : 'Also added as a tag in your library.'}
                        id="shop_type"
                        name="shop_type"
                        value={formData.shop_type}
                        onChange={(e) => handleChange(e as React.ChangeEvent<HTMLInputElement>)}
                        placeholder="Apothecary, general store, smithy"
                    />

                    <Field>
                        <Label htmlFor="description">Description</Label>
                        <Textarea
                            id="description"
                            name="description"
                            value={formData.description}
                            onChange={(e) => handleChange(e as React.ChangeEvent<HTMLTextAreaElement>)}
                            rows={4}
                        />
                    </Field>

                    <Textfield
                        label="Opening hours"
                        id="opening_hours"
                        name="opening_hours"
                        value={formData.opening_hours}
                        onChange={(e) => handleChange(e as React.ChangeEvent<HTMLInputElement>)}
                        placeholder="Dawn to dusk, closed on market days"
                    />

                    {error && <Notice tone="error">{error}</Notice>}

                    <ButtonGroup>
                        <Button disabled={saving} type="submit">
                            {saving
                                ? isNewShop
                                    ? 'Creating…'
                                    : 'Saving…'
                                : isNewShop
                                ? 'Create shop'
                                : 'Save changes'}
                        </Button>
                        <ButtonLink to={back.to}>Cancel</ButtonLink>
                    </ButtonGroup>
                </Form>
            </FormPanel>
        </WorkArea>
    )
}
