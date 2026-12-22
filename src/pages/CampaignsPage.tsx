import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'
import { Textfield } from '@digdir/designsystemet-react'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel, PanelHeader } from '../components/Panel'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { Campaign } from '../services/campaigns'

const Stack = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
    max-width: 720px;
`

const Rows = styled.ul`
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        display: flex;
        align-items: flex-end;
        flex-wrap: wrap;
        gap: var(--tm-space-sm) var(--tm-space-md);
        padding: var(--tm-space-lg) 0;
        border-top: 1px solid var(--tm-hairline);
    }

    li:first-child {
        border-top: none;
        padding-top: 0;
    }

    li > :first-child {
        flex: 1 1 240px;
    }
`

const Current = styled.span`
    align-self: center;
    color: var(--tm-ink-muted);
`

const Form = styled.form`
    display: flex;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: var(--tm-space-md);

    & > :first-child {
        flex: 1 1 240px;
    }
`

const CampaignRow = ({ campaign, current }: { campaign: Campaign; current: boolean }) => {
    const { rename, selectCampaign } = useCampaign()
    const navigate = useNavigate()
    const [name, setName] = useState(campaign.name)
    const [error, setError] = useState<string | null>(null)
    const changed = name.trim() !== campaign.name && name.trim() !== ''

    const save = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!changed) return
        try {
            await rename(campaign.id, name)
            setError(null)
        } catch (err) {
            setError((err as Error).message)
        }
    }

    return (
        <li>
            <Form onSubmit={save}>
                <Textfield label="Name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                <Button type="submit" variant="ghost" disabled={!changed}>
                    Rename
                </Button>
            </Form>
            {current ? (
                <Current>Current campaign</Current>
            ) : (
                <Button
                    variant="ghost"
                    onClick={() => {
                        selectCampaign(campaign.id)
                        navigate('/')
                    }}
                >
                    Switch to it
                </Button>
            )}
            {error && <Notice tone="error">{error}</Notice>}
        </li>
    )
}

export const CampaignsPage = () => {
    const { user, loading: authLoading } = useAuth()
    const { campaigns, campaign, loading, addCampaign } = useCampaign()
    const navigate = useNavigate()
    const [name, setName] = useState('')
    const [error, setError] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)

    if (authLoading || loading) {
        return (
            <WorkArea>
                <StatusMessage>Loading your campaigns…</StatusMessage>
            </WorkArea>
        )
    }

    if (!user) {
        return (
            <WorkArea>
                <PageHeader title="Campaigns" />
                <StatusMessage>Sign in to keep campaigns.</StatusMessage>
            </WorkArea>
        )
    }

    const create = async (e: React.FormEvent) => {
        e.preventDefault()
        setBusy(true)
        try {
            await addCampaign(name)
            navigate('/')
        } catch (err) {
            setError((err as Error).message)
            setBusy(false)
        }
    }

    return (
        <WorkArea>
            <PageHeader
                title="Campaigns"
                description="Each campaign has its own sessions and its own library, with its own keys."
            />
            <Stack>
                {campaigns.length > 0 && (
                    <Panel aria-labelledby="yours-heading">
                        <PanelHeader title="Your campaigns" id="yours-heading" />
                        <Rows>
                            {campaigns.map((c) => (
                                <CampaignRow key={c.id} campaign={c} current={c.id === campaign?.id} />
                            ))}
                        </Rows>
                    </Panel>
                )}
                <Panel aria-labelledby="new-heading">
                    <PanelHeader title="New campaign" id="new-heading" />
                    <Form onSubmit={create}>
                        <Textfield
                            label="Name"
                            value={name}
                            maxLength={80}
                            placeholder="The Sundered Coast"
                            onChange={(e) => setName(e.target.value)}
                        />
                        <Button type="submit" disabled={busy || !name.trim()}>
                            Start campaign
                        </Button>
                    </Form>
                    {error && <Notice tone="error">{error}</Notice>}
                </Panel>
            </Stack>
        </WorkArea>
    )
}
