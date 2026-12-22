import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Table } from '@digdir/designsystemet-react'
import { Plus } from 'lucide-react'
import { getAllShops } from '../services/getAllShops'
import { Database } from '../database-generated.types'
import { ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel } from '../components/Panel'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'

type Shop = Database['public']['Tables']['shop']['Row']

export const AdminPage = () => {
    const [shops, setShops] = useState<Shop[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const navigate = useNavigate()

    useEffect(() => {
        const fetchShops = async () => {
            try {
                setShops((await getAllShops()).filter((shop) => shop.campaign_id === null))
            } catch (err) {
                setError("Couldn't load the shops. Check your connection and reload the page.")
                console.error(err)
            } finally {
                setLoading(false)
            }
        }

        fetchShops()
    }, [])

    return (
        <WorkArea>
            <PageHeader
                title="Example shops"
                description={
                    loading || error ? undefined : (
                        <>
                            The shops everyone sees, signed in or not. Only admins can change them.{' '}
                            <span className="tm-numerals">
                                {shops.length} shop{shops.length !== 1 ? 's' : ''}.
                            </span>
                        </>
                    )
                }
                actions={
                    <ButtonLink to="/shop/new?example=1" variant="primary">
                        <Plus size={18} aria-hidden />
                        New example shop
                    </ButtonLink>
                }
            />

            {loading && <StatusMessage role="status">Loading shops…</StatusMessage>}
            {error && <Notice tone="error">{error}</Notice>}
            {!loading && !error && shops.length === 0 && (
                <StatusMessage>No example shops yet. Use New example shop to add the first one.</StatusMessage>
            )}

            {shops.length > 0 && (
                <Panel aria-label="Example shops">
                    <Table hover>
                        <Table.Head>
                            <Table.Row>
                                <Table.HeaderCell>Name</Table.HeaderCell>
                                <Table.HeaderCell>Location</Table.HeaderCell>
                                <Table.HeaderCell>Type</Table.HeaderCell>
                                <Table.HeaderCell>Opening hours</Table.HeaderCell>
                            </Table.Row>
                        </Table.Head>
                        <Table.Body>
                            {shops.map((shop) => (
                                // The name is the real link; clicking anywhere on the row is a shortcut.
                                <Table.Row
                                    key={shop.id}
                                    onClick={() => navigate(`/shop/${shop.id}/manage`)}
                                    style={{ cursor: 'pointer' }}
                                >
                                    <Table.Cell>
                                        <Link className="ds-link" to={`/shop/${shop.id}/manage`}>
                                            {shop.name || 'Unnamed shop'}
                                        </Link>
                                    </Table.Cell>
                                    <Table.Cell>{shop.location || '–'}</Table.Cell>
                                    <Table.Cell>{shop.shop_type || '–'}</Table.Cell>
                                    <Table.Cell>{shop.opening_hours || '–'}</Table.Cell>
                                </Table.Row>
                            ))}
                        </Table.Body>
                    </Table>
                </Panel>
            )}
        </WorkArea>
    )
}
