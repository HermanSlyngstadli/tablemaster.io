import React from 'react'
import { NavLink } from 'react-router-dom'
import styled from 'styled-components'
import { CartIcon } from '../icons/CartIcon'
import { DiceIcon } from '../icons/DiceIcon'
import { HomeIcon } from '../icons/HomeIcon'
import { MapIcon } from '../icons/MapIcon'
import { NoteIcon } from '../icons/NoteIcon'
import { Library } from 'lucide-react'

const ICON_SIZE = 22

/*
 * One navigation element for every width:
 *   desktop  76px plum rail, icon above a 13px label
 *   tablet   64px rail, 12px label
 *   phone    plum tab bar along the bottom
 */
const Rail = styled.nav`
    grid-area: rail;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--tm-space-xs);
    padding: var(--tm-space-sm) var(--tm-space-xs);
    box-sizing: border-box;
    background: var(--tm-plum);
    overflow-y: auto;

    @media (max-width: 767px) {
        flex-direction: row;
        gap: 0;
        padding: var(--tm-space-xs) var(--tm-space-xs) calc(var(--tm-space-xs) + env(safe-area-inset-bottom));
        border-top: 1px solid var(--tm-plum-line);
        overflow: visible;
    }
`

const Divider = styled.hr`
    width: 40px;
    margin: var(--tm-space-sm) auto;
    border: none;
    border-top: 1px solid var(--tm-plum-line);

    @media (max-width: 767px) {
        display: none;
    }
`

const Item = styled(NavLink)`
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--tm-space-xs);
    min-height: 60px;
    padding: var(--tm-space-sm) 2px;
    border-radius: var(--tm-radius-control);
    color: var(--tm-on-plum-muted);
    text-decoration: none;
    font: 500 13px / 1.2 var(--tm-font);
    text-align: center;

    &:hover {
        background: var(--tm-plum-raised);
        color: var(--tm-on-plum);
    }

    /* react-router sets aria-current="page" on the active link */
    &[aria-current='page'] {
        background: var(--tm-plum-line);
        color: #ffffff;
    }

    &:focus-visible {
        outline: 2px solid var(--tm-on-plum);
        outline-offset: -2px;
    }

    @media (max-width: 1279px) {
        min-height: 56px;
        font-size: 12px;
    }

    @media (max-width: 767px) {
        flex: 1;
        min-height: 52px;
        padding: var(--tm-space-xs) 0;
    }
`

type RailItem = {
    to: string
    label: string
    icon: React.ReactNode
    end?: boolean
}

// `end` keeps Home from matching every route; the tools stay active on their
// sub-pages too (/map/fantasy highlights Maps).
const HOME: RailItem = { to: '/', label: 'Home', icon: <HomeIcon color="currentColor" size={ICON_SIZE} />, end: true }

const LIBRARY: RailItem = { to: '/library', label: 'Library', icon: <Library size={ICON_SIZE} aria-hidden /> }

const TOOLS: RailItem[] = [
    { to: '/map', label: 'Maps', icon: <MapIcon color="currentColor" size={ICON_SIZE} /> },
    { to: '/name-generator', label: 'Names', icon: <DiceIcon color="currentColor" size={ICON_SIZE} /> },
    { to: '/soundscape', label: 'Sounds', icon: <NoteIcon color="currentColor" size={ICON_SIZE} /> },
    { to: '/shop', label: 'Shops', icon: <CartIcon color="currentColor" size={ICON_SIZE} /> },
]

const renderItem = (item: RailItem) => (
    <Item key={item.to} to={item.to} end={item.end}>
        {item.icon}
        <span>{item.label}</span>
    </Item>
)

export const ToolRail = () => (
    <Rail aria-label="Main">
        {renderItem(HOME)}
        {renderItem(LIBRARY)}
        <Divider />
        {TOOLS.map(renderItem)}
    </Rail>
)
