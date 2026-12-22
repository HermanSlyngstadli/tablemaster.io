import React, { useEffect, useState } from 'react'
import styled from 'styled-components'
import { getAllShops } from '../services/getAllShops'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'
import { Notice } from '../components/Notice'
import { LinkPanel, PanelGrid } from '../components/Panel'
import { Plus } from 'lucide-react'
import { Button, ButtonLink } from '../components/Button'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { Shop } from '../services/shops'

/*

    Magic Shop Ids:
    The Gilded Culdron          – 1ba4e677-34c2-4553-a007-bce5c9e30f51
    Moonveil Tomes & Scrolls    – 23f8b28e-9575-4186-87ae-51abc65c5d07
    The Arcane Trinket          – a6e5082a-7ff3-408a-9c4d-4f6806965d5c
    Runestone Relics            – c072b199-2a44-4b3f-b8ef-d7e4fe145eb1

*/

const Meta = styled.p`
    margin: 0;
    font: var(--tm-type-label);
    letter-spacing: var(--tm-type-label-tracking);
    text-transform: uppercase;
    color: var(--tm-ink-muted);
`

const Description = styled.p`
    margin: 0;
    font: var(--tm-type-body);
    font-size: 16px;
`

const Section = styled.section`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
`

const SectionTitle = styled.h2`
    margin: 0;
    font: var(--tm-type-headline);
`

export const ShopLandingPage = () => {
    const { user, signInWithGoogle } = useAuth()
    const { campaign } = useCampaign()
    const library = useLibrary()
    const [shops, setShops] = useState<Shop[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    // Signing in or out changes which shops the database returns.
    useEffect(() => {
        let cancelled = false
        setLoading(true)
        getAllShops()
            .then((list) => !cancelled && (setShops(list), setError(null)))
            .catch((err) => {
                if (cancelled) return
                setError("Couldn't load the shops. Check your connection and reload the page.")
                console.error(err)
            })
            .finally(() => !cancelled && setLoading(false))
        return () => {
            cancelled = true
        }
    }, [user?.id])

    const byName = (a: Shop, b: Shop) => (a.name ?? '').localeCompare(b.name ?? '')
    const examples = shops.filter((shop) => shop.campaign_id === null).sort(byName)
    const yours = shops
        .filter((shop) => campaign && shop.campaign_id === campaign.id)
        .map((shop) => ({ shop, entry: library.entries.find((e) => e.id === shop.library_entry_id) }))
        .sort((a, b) => (a.entry?.number ?? 0) - (b.entry?.number ?? 0))

    const renderShop = (shop: Shop, keyText?: string) => (
        <li key={shop.id}>
            <LinkPanel to={`/shop/${shop.id}`}>
                {keyText && <Meta className="tm-numerals">{keyText}</Meta>}
                <h3>{shop.name || 'Unnamed shop'}</h3>
                {(shop.location || shop.shop_type) && (
                    <Meta>{[shop.location, shop.shop_type].filter(Boolean).join(' · ')}</Meta>
                )}
                {shop.description && <Description>{shop.description}</Description>}
            </LinkPanel>
        </li>
    )

    return (
        <WorkArea>
            <PageHeader
                title="Shops"
                description="Shops and what they sell, ready to show your players."
                actions={
                    user && (
                        <ButtonLink to="/shop/new" variant="primary">
                            <Plus size={18} aria-hidden />
                            New shop
                        </ButtonLink>
                    )
                }
            />
            {loading && <StatusMessage role="status">Loading shops…</StatusMessage>}
            {error && <Notice tone="error">{error}</Notice>}

            {!loading && !error && (
                <>
                    {user ? (
                        <Section aria-labelledby="your-shops">
                            <SectionTitle id="your-shops">
                                {campaign ? `Shops in ${campaign.name}` : 'Your shops'}
                            </SectionTitle>
                            {yours.length > 0 ? (
                                <PanelGrid>
                                    {yours.map(({ shop, entry }) =>
                                        renderShop(shop, entry ? `Shop ${entry.number} · S${entry.number}` : undefined)
                                    )}
                                </PanelGrid>
                            ) : (
                                <StatusMessage>
                                    No shops yet. Use New shop to make one; it gets a key in your library, and you can
                                    fill it with items to show your players.
                                </StatusMessage>
                            )}
                        </Section>
                    ) : (
                        <StatusMessage>
                            <Button variant="ghost" onClick={() => signInWithGoogle(window.location.href)}>
                                Sign in
                            </Button>{' '}
                            to make shops for your own campaign.
                        </StatusMessage>
                    )}

                    <Section aria-labelledby="example-shops">
                        <SectionTitle id="example-shops">Example shops</SectionTitle>
                        {examples.length > 0 ? (
                            <PanelGrid>{examples.map((shop) => renderShop(shop))}</PanelGrid>
                        ) : (
                            <StatusMessage>No example shops yet.</StatusMessage>
                        )}
                    </Section>
                </>
            )}
        </WorkArea>
    )
}
