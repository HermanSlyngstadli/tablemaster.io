import React, { useState } from 'react'
import styled from 'styled-components'
import { Table } from '@digdir/designsystemet-react'
import { KeyedLink } from '../components/keys/KeyedLink'
import { KeyBadge } from '../components/keys/KeyBadge'
import { KEY_CATEGORIES, KeyCategory, KeyedEntry } from '../components/keys/keys'
import { Notice } from '../components/Notice'
import { Button } from '../components/Button'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { toKeyedEntry } from '../services/library'
import { Panel, PanelHeader } from '../components/Panel'
import { PageHeader, WorkArea } from '../components/WorkArea'

/*
 * A reference page for the keyed link and key badge, filled with example
 * content until the library exists. Not in the rail; open it at /design.
 */

const EXAMPLES: Record<string, KeyedEntry> = {
    mirandir: {
        category: 'N',
        number: 12,
        name: 'Mirandir',
        to: '/name-generator',
        tags: ['Elf', 'Ferryman', 'Ally'],
        description: 'Runs the night ferry across the Vell and never asks where you are going.',
        usedIn: ['Session 3, scene 2', 'L10 Sunnivik'],
    },
    sunnivik: {
        category: 'L',
        number: 10,
        name: 'Sunnivik',
        to: '/map/fantasy',
        tags: ['Village', 'Coast'],
        description: 'Fishing village on the cliffs, half empty since the storms began.',
        usedIn: ['M3 The Sundered Coast', 'Session 3, scene 1'],
    },
    coast: {
        category: 'M',
        number: 3,
        name: 'The Sundered Coast',
        to: '/map/fantasy',
        tags: ['Region'],
        description: 'Islands, reefs and the old lighthouse road.',
        usedIn: ['Session 2', 'Session 3'],
    },
    cauldron: {
        category: 'S',
        number: 4,
        name: 'The Gilded Cauldron',
        to: '/shop',
        tags: ['Potions', 'Sunnivik'],
        description: 'Potions and remedies, mostly genuine.',
        usedIn: ['L10 Sunnivik'],
    },
    storm: {
        category: 'A',
        number: 7,
        name: 'Storm outside the inn',
        to: '/soundscape',
        tags: ['Rain', 'Thunder', 'Inside'],
        description: 'Heavy rain on the shutters, distant thunder, a murmuring common room.',
        usedIn: ['Session 3, scene 2'],
    },
    long: {
        category: 'N',
        number: 108,
        name: 'Aldric Thornwood-Vellacourt, Keeper of the Ninth Lantern',
        to: '/name-generator',
        description: 'A very long name, to show how it is cut off.',
    },
}

const Body = styled.p`
    margin: 0;
    max-width: 68ch;
    font: var(--tm-type-body);
`

const Narrow = styled.div`
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--tm-space-sm);
    max-width: 260px;
    padding: var(--tm-space-md);
    border: 1px dashed var(--tm-hairline-strong);
    border-radius: var(--tm-radius-control);
`

const Badges = styled.ul`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-lg) var(--tm-space-xl);
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        display: flex;
        align-items: center;
        gap: var(--tm-space-sm);
        font: var(--tm-type-ui);
    }
`

// A run-mode sample: night colours inside the page, at run-mode sizes.
const RunSample = styled(Panel)`
    --tm-key-size: 20px;
    background: var(--tm-ground);

    h3 {
        margin: 0 0 var(--tm-space-md);
        font: var(--tm-type-run-display);
        letter-spacing: var(--tm-type-run-display-tracking);
        color: var(--tm-ink);

        @media (max-width: 767px) {
            font-size: 32px;
        }
    }

    p {
        margin: 0;
        max-width: 60ch;
        font: var(--tm-type-body);
        font-size: 22px;
        color: var(--tm-ink);
    }
`

const Stack = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
`

const Row = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-sm);
`

const Keys = styled.ul`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-sm);
    margin: 0;
    padding: 0;
    list-style: none;
`

// Temporary, until the tools save to the library (step 7): real entries from
// the database, marked as examples so they can be removed again.
const LiveLibrary = () => {
    const { user, signInWithGoogle } = useAuth()
    const { campaign, error: campaignError } = useCampaign()
    const { entries, add, remove } = useLibrary()
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const run = async (work: () => Promise<void>) => {
        setBusy(true)
        setError(null)
        try {
            await work()
        } catch (err) {
            setError((err as Error).message)
        } finally {
            setBusy(false)
        }
    }

    const addExamples = () =>
        run(async () => {
            // One at a time, so the keys come out in this order.
            for (const example of LIST) {
                await add({
                    category: example.category,
                    name: example.name,
                    description: example.description,
                    tags: example.tags,
                    data: { example: true },
                })
            }
        })

    const removeExamples = () =>
        run(async () => {
            const examples = entries.filter((e) => (e.data as { example?: boolean } | null)?.example)
            for (const entry of examples) await remove(entry.id)
        })

    const exampleCount = entries.filter((e) => (e.data as { example?: boolean } | null)?.example).length

    return (
        <Panel aria-labelledby="your-library">
            <PanelHeader title="Your library" id="your-library" />
            {!user ? (
                <Stack>
                    <Body>Sign in to try keys with your own campaign.</Body>
                    <Row>
                        <Button variant="ghost" onClick={() => signInWithGoogle(window.location.href)}>
                            Sign in with Google
                        </Button>
                    </Row>
                </Stack>
            ) : (
                <Stack>
                    <Body>
                        {campaign ? (
                            <>
                                Campaign: <strong>{campaign.name}</strong>.{' '}
                            </>
                        ) : (
                            'You have no campaign yet; adding examples creates one. '
                        )}
                        Keys come from the database and are never reused, so adding, removing and adding again gives new
                        numbers.
                    </Body>
                    {(error || campaignError) && <Notice tone="error">{error || campaignError}</Notice>}
                    {entries.length > 0 ? (
                        <Keys aria-label="Entries in this campaign">
                            {entries.map((row) => (
                                <li key={row.id}>
                                    <KeyedLink entry={toKeyedEntry(row)} />
                                </li>
                            ))}
                        </Keys>
                    ) : (
                        campaign && <Body>This campaign&apos;s library is empty.</Body>
                    )}
                    <Row>
                        <Button onClick={addExamples} disabled={busy}>
                            Add example entries
                        </Button>
                        {exampleCount > 0 && (
                            <Button variant="ghost" onClick={removeExamples} disabled={busy}>
                                Remove example entries
                            </Button>
                        )}
                    </Row>
                </Stack>
            )}
        </Panel>
    )
}

const LIST: KeyedEntry[] = [EXAMPLES.mirandir, EXAMPLES.sunnivik, EXAMPLES.coast, EXAMPLES.cauldron, EXAMPLES.storm]

export const DesignReferencePage = () => (
    <WorkArea>
        <PageHeader
            title="Keyed links"
            description="Everything a game master saves gets a key in its category, and shows as a keyed link wherever it appears. Hover one, or tab to it, to see its preview."
        />
        <Notice>Everything below Your library is example content, not saved anywhere.</Notice>

        <LiveLibrary />

        <Panel aria-labelledby="in-text">
            <PanelHeader title="In text" id="in-text" />
            <Body>
                The party reaches <KeyedLink entry={EXAMPLES.sunnivik} /> as the storm breaks. Down at the jetty,{' '}
                <KeyedLink entry={EXAMPLES.mirandir} /> offers to row them across, but only after dark. If they wait,
                play <KeyedLink entry={EXAMPLES.storm} /> and let them shop at <KeyedLink entry={EXAMPLES.cauldron} />;
                the way to the lighthouse is on <KeyedLink entry={EXAMPLES.coast} />.
            </Body>
        </Panel>

        <Panel aria-labelledby="in-a-list">
            <PanelHeader title="In a list" id="in-a-list" />
            <Table hover>
                <Table.Head>
                    <Table.Row>
                        <Table.HeaderCell>Entry</Table.HeaderCell>
                        <Table.HeaderCell>Description</Table.HeaderCell>
                    </Table.Row>
                </Table.Head>
                <Table.Body>
                    {LIST.map((entry, index) => (
                        <Table.Row key={entry.name} aria-selected={index === 1 ? true : undefined}>
                            <Table.Cell>
                                <KeyedLink entry={entry} dense />
                            </Table.Cell>
                            <Table.Cell style={{ color: 'var(--tm-ink-muted)' }}>{entry.description}</Table.Cell>
                        </Table.Row>
                    ))}
                </Table.Body>
            </Table>
        </Panel>

        <Panel aria-labelledby="long-names">
            <PanelHeader title="Long names" id="long-names" />
            <Stack>
                <Body>In a narrow space the name is cut off; the key always shows in full.</Body>
                <Narrow>
                    <KeyedLink entry={EXAMPLES.long} />
                    <KeyedLink entry={EXAMPLES.storm} dense />
                </Narrow>
            </Stack>
        </Panel>

        <Panel aria-labelledby="categories">
            <PanelHeader title="Categories" id="categories" />
            <Badges>
                {(Object.keys(KEY_CATEGORIES) as KeyCategory[]).map((category) => (
                    <li key={category}>
                        <KeyBadge category={category} />
                        {KEY_CATEGORIES[category].plural}
                    </li>
                ))}
            </Badges>
        </Panel>

        <Stack>
            <PanelHeader title="In run mode" id="run-mode" />
            <RunSample data-color-scheme="dark" aria-labelledby="run-mode">
                <h3>Storm at the jetty</h3>
                <p>
                    <KeyedLink entry={EXAMPLES.mirandir} /> waits with a lantern. Rain hammers the boards.
                </p>
            </RunSample>
        </Stack>
    </WorkArea>
)
