import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import styled from 'styled-components'
import { AlertTriangle, Plus } from 'lucide-react'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel } from '../components/Panel'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'
import { formatWhen, sceneCount, sessionGaps, useSessions } from '../components/sessions/prep'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { createSession, sessionTitle } from '../services/sessions'

const Rows = styled.ol`
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        border-top: 1px solid var(--tm-hairline);
    }

    li:first-child {
        border-top: none;
    }
`

const RowLink = styled(Link)`
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--tm-space-md) var(--tm-space-sm);
    margin: 0 calc(-1 * var(--tm-space-sm));
    border-radius: var(--tm-radius-control);
    text-decoration: none;
    color: var(--tm-ink);

    &:hover {
        background: var(--tm-surface-hover);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: -2px;
    }
`

const RowTitle = styled.span`
    font: var(--tm-type-ui);
    font-weight: 700;
    font-size: 18px;
    color: var(--tm-key);
`

const RowMeta = styled.span`
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--tm-space-md);
    color: var(--tm-ink-muted);
`

const GapCount = styled.span`
    display: inline-flex;
    align-items: center;
    gap: var(--tm-space-xs);
    color: var(--tm-warning-ink);
`

export const SessionsPage = () => {
    const { user, loading: authLoading, signInWithGoogle } = useAuth()
    const { campaign, ensureCampaign } = useCampaign()
    const { sessions, loading, error } = useSessions()
    const navigate = useNavigate()
    const [busy, setBusy] = useState(false)
    const [createError, setCreateError] = useState<string | null>(null)

    if (authLoading) return null

    if (!user) {
        return (
            <WorkArea>
                <PageHeader title="Sessions" description="Plan each session as a list of scenes." />
                <Notice
                    action={
                        <button type="button" onClick={() => signInWithGoogle(window.location.href)}>
                            Sign in
                        </button>
                    }
                >
                    Sessions belong to a campaign. Sign in to plan them.
                </Notice>
            </WorkArea>
        )
    }

    const newSession = async () => {
        setBusy(true)
        setCreateError(null)
        try {
            const c = campaign ?? (await ensureCampaign())
            const row = await createSession(c.id, '')
            navigate(`/sessions/${row.number}`)
        } catch (err) {
            setCreateError((err as Error).message)
            setBusy(false)
        }
    }

    const newestFirst = [...sessions].sort((a, b) => b.number - a.number)

    return (
        <WorkArea>
            <PageHeader
                title="Sessions"
                description={campaign ? `In ${campaign.name}` : undefined}
                actions={
                    <Button onClick={newSession} disabled={busy}>
                        <Plus size={18} aria-hidden />
                        New session
                    </Button>
                }
            />
            {createError && <Notice tone="error">{createError}</Notice>}
            {error && <Notice tone="error">{error}</Notice>}
            {loading ? (
                <StatusMessage>Loading sessions…</StatusMessage>
            ) : sessions.length === 0 ? (
                <StatusMessage>No sessions yet. Make one with New session.</StatusMessage>
            ) : (
                <Panel aria-label="Sessions">
                    <Rows>
                        {newestFirst.map((s) => {
                            const gaps = sessionGaps(s).length
                            return (
                                <li key={s.id}>
                                    <RowLink to={`/sessions/${s.number}`}>
                                        <RowTitle>{sessionTitle(s)}</RowTitle>
                                        <RowMeta className="tm-numerals">
                                            <span>{s.scheduled_at ? formatWhen(s.scheduled_at) : 'No date set'}</span>
                                            <span>{sceneCount(s.scenes.length)}</span>
                                            {gaps > 0 && (
                                                <GapCount>
                                                    <AlertTriangle size={15} aria-hidden />
                                                    {gaps === 1 ? '1 gap in prep' : `${gaps} gaps in prep`}
                                                </GapCount>
                                            )}
                                        </RowMeta>
                                    </RowLink>
                                </li>
                            )
                        })}
                    </Rows>
                </Panel>
            )}
        </WorkArea>
    )
}
