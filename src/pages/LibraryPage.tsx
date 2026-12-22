import { useSearchParams } from 'react-router-dom'
import { useCampaign } from '../contexts/CampaignContext'
import { LibraryBrowser } from '../components/library/LibraryBrowser'
import { Panel } from '../components/Panel'
import { PageHeader, WorkArea } from '../components/WorkArea'

/** The whole library as a page: what phones get from the tab bar, and desktops from the panel. */
export const LibraryPage = () => {
    const { campaign } = useCampaign()
    // /library?q=harbour&search: the header's search on phones lands here.
    const [params] = useSearchParams()

    return (
        <WorkArea>
            <PageHeader
                title="Library"
                description={
                    campaign
                        ? `Everything saved in ${campaign.name}, by key.`
                        : 'Everything you save from the tools, by key.'
                }
            />
            <Panel aria-label="Library entries">
                <LibraryBrowser initialQuery={params.get('q') ?? ''} focusSearch={params.has('search')} />
            </Panel>
        </WorkArea>
    )
}
