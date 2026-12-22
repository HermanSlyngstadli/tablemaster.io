import React from 'react'
import { useCampaign } from '../contexts/CampaignContext'
import { LibraryBrowser } from '../components/library/LibraryBrowser'
import { Panel } from '../components/Panel'
import { PageHeader, WorkArea } from '../components/WorkArea'

/** The whole library as a page: what phones get from the tab bar, and desktops from the panel. */
export const LibraryPage = () => {
    const { campaign } = useCampaign()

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
                <LibraryBrowser />
            </Panel>
        </WorkArea>
    )
}
