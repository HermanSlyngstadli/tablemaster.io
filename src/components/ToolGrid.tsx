import { AudioLines, Dices, Map, Store } from 'lucide-react'
import styled from 'styled-components'
import { LinkPanel, PanelGrid } from './Panel'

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

/** The four tools, as link panels. */
export const ToolGrid = ({ headingLevel = 2 }: { headingLevel?: 2 | 3 }) => {
    const Heading = `h${headingLevel}` as const
    return (
        <PanelGrid>
            {TOOLS.map(({ to, title, description, icon: Icon }) => (
                <li key={to}>
                    <LinkPanel to={to}>
                        <IconTile aria-hidden>
                            <Icon size={22} />
                        </IconTile>
                        <Heading>{title}</Heading>
                        <Description>{description}</Description>
                    </LinkPanel>
                </li>
            ))}
        </PanelGrid>
    )
}
