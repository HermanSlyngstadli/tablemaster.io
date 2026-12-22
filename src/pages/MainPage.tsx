import { ToolGrid } from '../components/ToolGrid'
import { PageHeader, WorkArea } from '../components/WorkArea'
import { useAuth } from '../contexts/AuthContext'
import { CampaignHome } from './CampaignHome'

/** /tools: every tool, for the phone's Tools tab and signed-out visitors. */
export const ToolsPage = ({ title = 'Tools' }: { title?: string }) => (
    <WorkArea>
        <PageHeader title={title} description="Tools for preparing and running your tabletop sessions." />
        <ToolGrid />
    </WorkArea>
)

/** Signed in, home is your campaign; signed out, it's the tools. */
export const MainPage = () => {
    const { user, loading } = useAuth()
    if (loading) return null
    return user ? <CampaignHome /> : <ToolsPage title="TableMaster" />
}
