import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import styled from 'styled-components'
import { Textfield } from '@digdir/designsystemet-react'
import { Play, Plus } from 'lucide-react'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel, PanelHeader } from '../components/Panel'
import { PageHeader, StatusMessage, ToolColumns, WorkArea } from '../components/WorkArea'
import { KeyBadge } from '../components/keys/KeyBadge'
import { KeyedLink } from '../components/keys/KeyedLink'
import { KEY_CATEGORIES, KeyCategory } from '../components/keys/keys'
import { formatWhen, pickNextSession, sceneCount, sessionGaps, useSessions } from '../components/sessions/prep'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { createSession, Session, sessionTitle } from '../services/sessions'
import { toKeyedEntry } from '../services/library'
import { ToolGrid } from '../components/ToolGrid'

/*
 * Campaign home: the next session first (with any gaps in its prep), then the
 * other sessions, the library at a glance, and the tools.
 */

const Stack = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
    min-width: 0;
`

const NextSession = styled(Panel)`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-md);

    h2 {
        margin: 0;
        font: var(--tm-type-headline);
    }

    h2 a {
        color: inherit;
        text-decoration: none;
    }

    h2 a:hover {
        text-decoration: underline;
    }
`

const Meta = styled.p`
    margin: 0;
    font: var(--tm-type-ui);
    font-weight: 400;
    color: var(--tm-ink-muted);
`

const Gaps = styled.ul`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
    margin: 0;
    padding: 0;
    list-style: none;
`

const Actions = styled.div`
    display: flex;
    gap: var(--tm-space-sm);
    flex-wrap: wrap;
`

const Rows = styled.ul`
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: var(--tm-space-md) 0;
        border-top: 1px solid var(--tm-hairline);
    }

    li:first-child {
        border-top: none;
        padding-top: 0;
    }

    a {
        font: var(--tm-type-ui);
        font-weight: 700;
        color: var(--tm-key);
    }
`

const Counts = styled.ul`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: var(--tm-space-sm) var(--tm-space-lg);
    margin: 0 0 var(--tm-space-lg);
    padding: 0;
    list-style: none;

    li {
        display: flex;
        align-items: center;
        gap: var(--tm-space-sm);
        font: var(--tm-type-ui);
        font-weight: 400;
    }
`

const Recent = styled.ul`
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--tm-space-sm);
    margin: 0;
    padding: 0;
    list-style: none;
    max-width: 100%;

    li {
        max-width: 100%;
    }
`

const SectionTitle = styled.h2`
    margin: 0 0 var(--tm-space-lg);
    font: var(--tm-type-title);
`

const StartForm = styled.form`
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--tm-space-lg);
    max-width: 420px;
`

const sessionMeta = (session: Session) =>
    [session.scheduled_at ? formatWhen(session.scheduled_at) : 'No date set', sceneCount(session.scenes.length)].join(
        ' · '
    )

const StartCampaign = () => {
    const { addCampaign } = useCampaign()
    const [name, setName] = useState('')
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        setBusy(true)
        try {
            await addCampaign(name)
        } catch (err) {
            setError((err as Error).message)
            setBusy(false)
        }
    }

    return (
        <Panel aria-labelledby="start-heading">
            <PanelHeader title="Start your campaign" id="start-heading" />
            <StartForm onSubmit={submit}>
                <Meta>
                    A campaign keeps your sessions and your library of NPCs, places, maps, shops and ambiences together.
                </Meta>
                <Textfield
                    label="Campaign name"
                    value={name}
                    maxLength={80}
                    placeholder="My campaign"
                    onChange={(e) => setName(e.target.value)}
                />
                {error && <Notice tone="error">{error}</Notice>}
                <Button type="submit" disabled={busy}>
                    {busy ? 'Starting…' : 'Start campaign'}
                </Button>
            </StartForm>
        </Panel>
    )
}

export const CampaignHome = () => {
    const { campaign, loading: campaignLoading } = useCampaign()
    const library = useLibrary()
    const { sessions, loading, error } = useSessions()
    const navigate = useNavigate()
    const [creating, setCreating] = useState(false)
    const [createError, setCreateError] = useState<string | null>(null)

    const next = pickNextSession(sessions)
    const others = useMemo(
        () => [...sessions].filter((s) => s.id !== next?.session.id).sort((a, b) => b.number - a.number),
        [sessions, next?.session.id]
    )

    const counts = useMemo(() => {
        const byCategory = new Map<KeyCategory, number>()
        for (const e of library.entries)
            byCategory.set(e.category as KeyCategory, (byCategory.get(e.category as KeyCategory) ?? 0) + 1)
        return (Object.keys(KEY_CATEGORIES) as KeyCategory[]).map((c) => ({
            category: c,
            count: byCategory.get(c) ?? 0,
        }))
    }, [library.entries])

    const recent = useMemo(
        () => [...library.entries].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5),
        [library.entries]
    )

    if (campaignLoading) {
        return (
            <WorkArea>
                <StatusMessage>Loading your campaign…</StatusMessage>
            </WorkArea>
        )
    }

    if (!campaign) {
        return (
            <WorkArea>
                <PageHeader title="Welcome to TableMaster" />
                <Stack>
                    <StartCampaign />
                    <section aria-labelledby="tools-heading">
                        <SectionTitle id="tools-heading">Tools</SectionTitle>
                        <ToolGrid headingLevel={3} />
                    </section>
                </Stack>
            </WorkArea>
        )
    }

    const newSession = async () => {
        setCreating(true)
        setCreateError(null)
        try {
            const row = await createSession(campaign.id, '')
            navigate(`/sessions/${row.number}`)
        } catch (err) {
            setCreateError((err as Error).message)
            setCreating(false)
        }
    }

    return (
        <WorkArea>
            <PageHeader
                eyebrow={<span className="tm-label">Campaign</span>}
                title={campaign.name}
                actions={
                    <Button onClick={newSession} disabled={creating}>
                        <Plus size={18} aria-hidden />
                        New session
                    </Button>
                }
            />
            {createError && <Notice tone="error">{createError}</Notice>}
            {error && <Notice tone="error">{error}</Notice>}

            <Stack>
                <ToolColumns aside>
                    <Stack>
                        {loading ? (
                            <StatusMessage>Loading sessions…</StatusMessage>
                        ) : next ? (
                            <NextSession aria-labelledby="next-heading">
                                <span className="tm-label">{next.upcoming ? 'Next session' : 'Latest session'}</span>
                                <h2 id="next-heading">
                                    <Link to={`/sessions/${next.session.number}`}>{sessionTitle(next.session)}</Link>
                                </h2>
                                <Meta className="tm-numerals">{sessionMeta(next.session)}</Meta>
                                {sessionGaps(next.session).length > 0 && (
                                    <Gaps aria-label="Gaps in prep">
                                        {sessionGaps(next.session).map((gap) => (
                                            <li key={gap.id}>
                                                <Notice action={<Link to={gap.to}>{gap.action}</Link>}>
                                                    {gap.message}
                                                </Notice>
                                            </li>
                                        ))}
                                    </Gaps>
                                )}
                                <Actions>
                                    <ButtonLink variant="primary" to={`/sessions/${next.session.number}`}>
                                        Prepare session
                                    </ButtonLink>
                                    {next.session.scenes.length > 0 && (
                                        <ButtonLink variant="ghost" to={`/run/${next.session.number}`}>
                                            <Play size={18} aria-hidden />
                                            Run session
                                        </ButtonLink>
                                    )}
                                </Actions>
                            </NextSession>
                        ) : (
                            <NextSession aria-labelledby="next-heading">
                                <span className="tm-label">Next session</span>
                                <h2 id="next-heading">No sessions yet</h2>
                                <Meta>
                                    Plan a session as a list of scenes, each with its notes, ambience and the NPCs and
                                    places it uses.
                                </Meta>
                                <Actions>
                                    <Button onClick={newSession} disabled={creating}>
                                        Plan your first session
                                    </Button>
                                </Actions>
                            </NextSession>
                        )}

                        {others.length > 0 && (
                            <Panel aria-labelledby="sessions-heading">
                                <PanelHeader title="Other sessions" id="sessions-heading">
                                    <Link to="/sessions">All sessions</Link>
                                </PanelHeader>
                                <Rows>
                                    {others.slice(0, 4).map((s) => (
                                        <li key={s.id}>
                                            <Link to={`/sessions/${s.number}`}>{sessionTitle(s)}</Link>
                                            <Meta className="tm-numerals">{sessionMeta(s)}</Meta>
                                        </li>
                                    ))}
                                </Rows>
                            </Panel>
                        )}
                    </Stack>

                    <Panel aria-labelledby="library-heading">
                        <PanelHeader title="Library" id="library-heading">
                            <Link to="/library">Open</Link>
                        </PanelHeader>
                        <Counts className="tm-numerals">
                            {counts.map(({ category, count }) => (
                                <li key={category}>
                                    <KeyBadge category={category} />
                                    {count}{' '}
                                    {count === 1 ? KEY_CATEGORIES[category].singular : KEY_CATEGORIES[category].plural}
                                </li>
                            ))}
                        </Counts>
                        {recent.length > 0 ? (
                            <>
                                <span className="tm-label" id="recent-label">
                                    Added lately
                                </span>
                                <Recent aria-labelledby="recent-label" style={{ marginTop: 'var(--tm-space-sm)' }}>
                                    {recent.map((row) => (
                                        <li key={row.id}>
                                            <KeyedLink entry={toKeyedEntry(row)} dense />
                                        </li>
                                    ))}
                                </Recent>
                            </>
                        ) : (
                            <Meta>Save names, maps, shops and scenes from the tools and they get a key here.</Meta>
                        )}
                    </Panel>
                </ToolColumns>

                <section aria-labelledby="tools-heading">
                    <SectionTitle id="tools-heading">Tools</SectionTitle>
                    <ToolGrid headingLevel={3} />
                </section>
            </Stack>
        </WorkArea>
    )
}
