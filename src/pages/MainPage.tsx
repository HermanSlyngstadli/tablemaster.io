import React from 'react'
import styled from 'styled-components'
import { AudioLines, Dices, Map, Store } from 'lucide-react'
import { LinkPanel, PanelGrid } from '../components/Panel'
import { PageHeader, WorkArea } from '../components/WorkArea'

const IconTile = styled.span`
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    margin-bottom: var(--tm-space-xs);
    border-radius: var(--tm-radius-control);
    background: var(--tm-ground-deep);
    color: var(--tm-ink);
`

const Description = styled.p`
    margin: 0;
    font: var(--tm-type-body);
    font-size: 16px;
    color: var(--tm-ink-muted);
`

const TOOLS = [
    {
        to: '/map',
        title: 'Maps',
        description: 'Generate a world map, or open one of the prepared maps.',
        icon: Map,
    },
    {
        to: '/name-generator',
        title: 'Name generator',
        description: 'Names for characters, places and creatures, in many styles.',
        icon: Dices,
    },
    {
        to: '/soundscape',
        title: 'Soundscape',
        description: 'Weather, places and effects that mix into one ambience at the table.',
        icon: AudioLines,
    },
    {
        to: '/shop',
        title: 'Shops',
        description: 'Shops and what they sell, ready to show your players.',
        icon: Store,
    },
]

export const MainPage = () => (
    <WorkArea>
        <PageHeader title="TableMaster" description="Tools for preparing and running your tabletop sessions." />
        <PanelGrid>
            {TOOLS.map(({ to, title, description, icon: Icon }) => (
                <li key={to}>
                    <LinkPanel to={to}>
                        <IconTile aria-hidden>
                            <Icon size={22} />
                        </IconTile>
                        <h2>{title}</h2>
                        <Description>{description}</Description>
                    </LinkPanel>
                </li>
            ))}
        </PanelGrid>
    </WorkArea>
)
