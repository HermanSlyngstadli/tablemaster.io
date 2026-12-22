import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import styled from 'styled-components'
import { Table } from '@digdir/designsystemet-react'
import { Pencil, Plus } from 'lucide-react'
import { getShop } from '../services/getShop'
import { getItemsByShop } from '../services/getItemsByShop'
import { Database } from '../database-generated.types'
import { ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel, PanelHeader } from '../components/Panel'
import { KeyBadge } from '../components/keys/KeyBadge'
import { keyCode } from '../components/keys/keys'
import { useAuth } from '../contexts/AuthContext'
import { useLibrary } from '../contexts/LibraryContext'
import { canManageShop, isExampleShop } from '../services/shops'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'

type Shop = Database['public']['Tables']['shop']['Row']
type ShopItem = Database['public']['Tables']['shop_item']['Row']

const Facts = styled.dl`
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: var(--tm-space-lg) var(--tm-space-xl);
    margin: 0;

    div {
        display: flex;
        flex-direction: column;
        gap: var(--tm-space-xs);
    }

    dd {
        margin: 0;
        font: var(--tm-type-body);
    }
`

const Thumb = styled.div`
    width: 48px;
    height: 48px;
    border-radius: var(--tm-radius-key);
    background: var(--tm-ground-deep);
    overflow: hidden;

    img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
`

const Status = styled.span<{ $sold: boolean }>`
    display: inline-block;
    padding: 1px 8px;
    border-radius: var(--tm-radius-key);
    font: var(--tm-type-label);
    letter-spacing: var(--tm-type-label-tracking);
    text-transform: uppercase;
    background: ${(p) => (p.$sold ? 'var(--tm-ground-deep)' : 'transparent')};
    color: ${(p) => (p.$sold ? 'var(--tm-ink)' : 'var(--tm-ink-muted)')};
`

const KeyLine = styled.span`
    display: inline-flex;
    align-items: center;
    gap: var(--tm-space-sm);
`

const Cost = styled.span`
    font-variant-numeric: var(--tm-numerals);
    white-space: nowrap;
`

export const ShopViewPage = () => {
    const { shopId } = useParams<{ shopId: string }>()
    const [shop, setShop] = useState<Shop | null>(null)
    const [items, setItems] = useState<ShopItem[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const { isAdmin } = useAuth()
    const library = useLibrary()

    useEffect(() => {
        const fetchData = async () => {
            try {
                const shops = await getShop(shopId)
                if (shops.length === 0) {
                    setError("This shop doesn't exist, or it has been removed.")
                    return
                }
                setShop(shops[0])
                setItems(await getItemsByShop(shopId))
            } catch (err) {
                setError("Couldn't load this shop. Check your connection and reload the page.")
                console.error(err)
            } finally {
                setLoading(false)
            }
        }

        fetchData()
    }, [shopId])

    const back =
        shop && isExampleShop(shop) && isAdmin
            ? { to: '/admin', label: 'Example shops' }
            : { to: '/shop', label: 'All shops' }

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

    if (!canManageShop(shop, isAdmin)) {
        return (
            <WorkArea>
                <PageHeader title={shop.name || 'Shop'} back={back} />
                <Notice tone="error">
                    This is an example shop, and only admins can change it. Make your own with New shop on the Shops
                    page.
                </Notice>
            </WorkArea>
        )
    }

    const entry = shop.library_entry_id ? library.entries.find((e) => e.id === shop.library_entry_id) : undefined

    const facts: [string, string | null][] = [
        ['Location', shop.location],
        ['Type', shop.shop_type],
        ['Opening hours', shop.opening_hours],
        ['Description', shop.description],
    ]

    return (
        <WorkArea>
            <PageHeader
                title={shop.name || 'Unnamed shop'}
                back={back}
                eyebrow={
                    entry ? (
                        <KeyLine className="tm-label tm-numerals">
                            <span aria-hidden>
                                <KeyBadge category="S" />
                            </span>
                            Shop {entry.number} · {keyCode({ category: 'S', number: entry.number })}
                        </KeyLine>
                    ) : (
                        isExampleShop(shop) && <span className="tm-label">Example shop</span>
                    )
                }
                actions={
                    <>
                        <ButtonLink to={`/shop/${shop.id}`}>View as players see it</ButtonLink>
                        <ButtonLink to={`/shop/${shop.id}/edit`} variant="primary">
                            <Pencil size={16} aria-hidden />
                            Edit shop
                        </ButtonLink>
                    </>
                }
            />

            <Panel aria-labelledby="details-heading">
                <PanelHeader title="Details" id="details-heading" />
                <Facts>
                    {facts
                        .filter(([, value]) => value)
                        .map(([label, value]) => (
                            <div key={label}>
                                <dt className="tm-label">{label}</dt>
                                <dd>{value}</dd>
                            </div>
                        ))}
                </Facts>
            </Panel>

            <Panel aria-labelledby="items-heading">
                <PanelHeader
                    id="items-heading"
                    title={
                        <>
                            Items <span className="tm-numerals">({items.length})</span>
                        </>
                    }
                >
                    <ButtonLink to={`/shop/${shop.id}/items/new`}>
                        <Plus size={18} aria-hidden />
                        New item
                    </ButtonLink>
                </PanelHeader>

                {items.length === 0 ? (
                    <StatusMessage>No items in this shop yet.</StatusMessage>
                ) : (
                    <Table hover>
                        <Table.Head>
                            <Table.Row>
                                <Table.HeaderCell>
                                    <span className="ds-sr-only">Image</span>
                                </Table.HeaderCell>
                                <Table.HeaderCell>Name</Table.HeaderCell>
                                <Table.HeaderCell>Type</Table.HeaderCell>
                                <Table.HeaderCell>Cost</Table.HeaderCell>
                                <Table.HeaderCell>Status</Table.HeaderCell>
                            </Table.Row>
                        </Table.Head>
                        <Table.Body>
                            {items.map((item) => (
                                <Table.Row key={item.id}>
                                    <Table.Cell>
                                        <Thumb>{item.image_url && <img src={item.image_url} alt="" />}</Thumb>
                                    </Table.Cell>
                                    <Table.Cell>
                                        <Link className="ds-link" to={`/shop/${shop.id}/items/${item.id}/edit`}>
                                            {item.name}
                                        </Link>
                                        {item.short_description && (
                                            <div style={{ color: 'var(--tm-ink-muted)' }}>{item.short_description}</div>
                                        )}
                                    </Table.Cell>
                                    <Table.Cell>{item.item_type}</Table.Cell>
                                    <Table.Cell>
                                        <Cost>{item.cost} gp</Cost>
                                    </Table.Cell>
                                    <Table.Cell>
                                        <Status $sold={item.sold}>{item.sold ? 'Sold' : 'Available'}</Status>
                                    </Table.Cell>
                                </Table.Row>
                            ))}
                        </Table.Body>
                    </Table>
                )}
            </Panel>
        </WorkArea>
    )
}
