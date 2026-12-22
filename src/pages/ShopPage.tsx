import React, { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import styled from 'styled-components'
import { Clock, MapPin, Settings2, Store } from 'lucide-react'
import { getItemsByShop } from '../services/getItemsByShop'
import { getShop } from '../services/getShop'
import { ItemShopCard } from '../components/ItemShopCard'
import Modal from '../components/Modal'
import { Notice } from '../components/Notice'
import { ButtonLink } from '../components/Button'
import { useAuth } from '../contexts/AuthContext'
import { canManageShop } from '../services/shops'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'
import { PanelTitle } from '../components/Panel'
import { Database } from '../database-generated.types'

/*

    Magic Shop Ids:
    The Gilded Culdron          – 1ba4e677-34c2-4553-a007-bce5c9e30f51
    Moonveil Tomes & Scrolls    – 23f8b28e-9575-4186-87ae-51abc65c5d07
    The Arcane Trinket          – a6e5082a-7ff3-408a-9c4d-4f6806965d5c
    Runestone Relics            – c072b199-2a44-4b3f-b8ef-d7e4fe145eb1

*/

type Shop = Database['public']['Tables']['shop']['Row']
type ShopItem = Database['public']['Tables']['shop_item']['Row']

const Facts = styled.ul`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-sm) var(--tm-space-xl);
    margin: 0;
    padding: 0;
    list-style: none;
    font: var(--tm-type-ui);
    color: var(--tm-ink-muted);

    li {
        display: inline-flex;
        align-items: center;
        gap: var(--tm-space-sm);
    }
`

const Section = styled.section`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
`

const ItemGrid = styled.ul`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: var(--tm-space-lg);
    margin: 0;
    padding: 0;
    list-style: none;
`

const Detail = styled.div`
    display: flex;
    gap: var(--tm-space-xl);
    flex-wrap: wrap;

    img {
        width: 15rem;
        max-width: 100%;
        border-radius: var(--tm-radius-control);
    }
`

const DetailText = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
    flex: 1;
    min-width: 14rem;

    p {
        margin: 0;
        font: var(--tm-type-body);
    }
`

const Lead = styled.p`
    && {
        font-weight: 500;
    }
`

const DetailCost = styled.p`
    && {
        font: var(--tm-type-title);
        font-variant-numeric: var(--tm-numerals);
    }
`

export const ShopPage = () => {
    const { uuid } = useParams<{ uuid: string }>()
    const [items, setItems] = useState<ShopItem[]>([])
    const [currentItem, setCurrentItem] = useState<ShopItem | null>(null)
    const [shop, setShop] = useState<Shop | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        const fetchItems = async () => {
            try {
                const shopData = await getShop(uuid)
                if (shopData.length === 0) {
                    setError("This shop doesn't exist, or it has been removed.")
                    return
                }
                setShop(shopData[0])
                setItems(await getItemsByShop(uuid))
            } catch (err) {
                setError("Couldn't load this shop. Check your connection and reload the page.")
                console.error(err)
            } finally {
                setLoading(false)
            }
        }

        if (uuid) {
            fetchItems()
        }
    }, [uuid])

    const { user, isAdmin } = useAuth()
    const back = { to: '/shop', label: 'All shops' }

    if (loading) {
        return (
            <WorkArea>
                <StatusMessage role="status">Loading shop…</StatusMessage>
            </WorkArea>
        )
    }

    if (error || !shop) {
        return (
            <WorkArea>
                <PageHeader title="Shop" back={back} />
                <Notice tone="error">{error}</Notice>
            </WorkArea>
        )
    }

    return (
        <WorkArea>
            <PageHeader
                title={shop.name || 'Unnamed shop'}
                description={shop.description}
                back={back}
                actions={
                    canManageShop(shop, isAdmin) &&
                    user && (
                        <ButtonLink to={`/shop/${shop.id}/manage`}>
                            <Settings2 size={16} aria-hidden />
                            Manage shop
                        </ButtonLink>
                    )
                }
            />
            <Facts aria-label="About this shop">
                {shop.location && (
                    <li>
                        <MapPin size={18} aria-hidden />
                        {shop.location}
                    </li>
                )}
                {shop.opening_hours && (
                    <li>
                        <Clock size={18} aria-hidden />
                        {shop.opening_hours}
                    </li>
                )}
                {shop.shop_type && (
                    <li>
                        <Store size={18} aria-hidden />
                        {shop.shop_type}
                    </li>
                )}
            </Facts>

            <Section aria-labelledby="items-heading">
                <PanelTitle id="items-heading">Items</PanelTitle>
                {items.length === 0 ? (
                    <StatusMessage>This shop has nothing for sale yet.</StatusMessage>
                ) : (
                    <ItemGrid>
                        {items.map((item) => (
                            <li key={item.id}>
                                <ItemShopCard
                                    heading={item.name}
                                    itemCost={item.cost}
                                    imageURL={item.image_url}
                                    tags={item.item_type}
                                    onClick={() => setCurrentItem(item)}
                                />
                            </li>
                        ))}
                    </ItemGrid>
                )}
            </Section>

            <Modal open={!!currentItem} onDismiss={() => setCurrentItem(null)}>
                {currentItem && (
                    <Detail>
                        {currentItem.image_url && <img src={currentItem.image_url} alt="" />}
                        <DetailText>
                            <PanelTitle>{currentItem.name}</PanelTitle>
                            <span className="tm-label">
                                {currentItem.item_type
                                    .split(',')
                                    .map((tag) => tag.trim())
                                    .filter(Boolean)
                                    .join(' · ')}
                            </span>
                            {currentItem.short_description && <Lead>{currentItem.short_description}</Lead>}
                            {currentItem.long_description && <p>{currentItem.long_description}</p>}
                            <DetailCost>{currentItem.cost} gp</DetailCost>
                        </DetailText>
                    </Detail>
                )}
            </Modal>
        </WorkArea>
    )
}
