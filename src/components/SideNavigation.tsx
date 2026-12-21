import React, { useEffect, useState } from 'react'
import { NavLink as RouterNavLink, useNavigate } from 'react-router-dom'
import styled, { css } from 'styled-components'
import { Avatar, Dropdown, Popover, ToggleGroup, Tooltip } from '@digdir/designsystemet-react'
import { CartIcon } from './icons/CartIcon'
import { DiceIcon } from './icons/DiceIcon'
import { HomeIcon } from './icons/HomeIcon'
import { MapIcon } from './icons/MapIcon'
import { NoteIcon } from './icons/NoteIcon'
import { RefreshIcon } from './icons/RefreshIcon'
import { SettingsIcon } from './icons/SettingsIcon'
import { SidebarIcon } from './icons/SidebarIcon'
import { UserIcon } from './icons/UserIcon'
import { MoonIcon, SystemIcon, ThemeIcon } from './icons/ThemeIcon'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'

const COLLAPSED_WIDTH = 64
const EXPANDED_WIDTH = 220
const STORAGE_KEY = 'nav-expanded'
const ICON_SIZE = 20

const NavContainer = styled.nav<{ $expanded: boolean }>`
    height: 100vh;
    width: ${(p) => (p.$expanded ? EXPANDED_WIDTH : COLLAPSED_WIDTH)}px;
    flex-shrink: 0;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px;
    background: var(--ds-color-neutral-background-default);
    border-right: 1px solid var(--ds-color-neutral-border-subtle);
    position: relative;
    z-index: 3;
    overflow-x: hidden;
    transition: width 150ms ease;

    @media (prefers-reduced-motion: reduce) {
        transition: none;
    }
`

const Brand = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    height: 40px;
    margin-bottom: 12px;
    white-space: nowrap;
`

const BrandMark = styled.span`
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--ds-border-radius-md, 8px);
    background: var(--ds-color-primary-base-default);
    color: var(--ds-color-primary-base-contrast-default);
    font-weight: 700;
    font-size: 1.25rem;
`

const BrandName = styled.span`
    font-weight: 700;
    font-size: 1.1rem;
    color: var(--ds-color-neutral-text-default);
`

const GroupLabel = styled.span`
    margin: 16px 10px 4px;
    font-size: 0.7rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--ds-color-neutral-text-subtle);
    white-space: nowrap;
`

const Divider = styled.hr`
    width: 100%;
    margin: 12px 0;
    border: none;
    border-top: 1px solid var(--ds-color-neutral-border-subtle);
`

const Spacer = styled.div`
    flex: 1;
`

// Shared by links and buttons so every row lines up and behaves the same.
const itemStyles = css`
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 40px;
    padding: 0 10px;
    box-sizing: border-box;
    border: none;
    border-radius: var(--ds-border-radius-md, 8px);
    background: transparent;
    color: var(--ds-color-neutral-text-subtle);
    font: inherit;
    font-size: 0.95rem;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;

    svg {
        flex-shrink: 0;
    }

    &:hover {
        background: var(--ds-color-neutral-surface-hover);
        color: var(--ds-color-neutral-text-default);
    }

    &:focus-visible {
        outline: 2px solid var(--ds-color-focus-outer);
        outline-offset: 2px;
    }
`

const NavItemLink = styled(RouterNavLink)`
    ${itemStyles}

    /* react-router sets aria-current="page" on the active link. */
    &[aria-current='page'] {
        background: var(--ds-color-primary-surface-tinted);
        color: var(--ds-color-primary-text-default);
        font-weight: 600;
    }
`

// styled-components 5 only forwards attributes it knows, and it doesn't know
// React 19's popoverTarget — without this the Settings/Profile triggers lose
// their link to the popover and never open it.
const NavItemButton = styled.button.withConfig({
    shouldForwardProp: (prop, defaultValidatorFn) => (prop as string) === 'popoverTarget' || defaultValidatorFn(prop),
})`
    ${itemStyles}
`

const ProfileText = styled.span`
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.2;
    text-align: left;

    span {
        overflow: hidden;
        text-overflow: ellipsis;
    }
`

const ProfileEmail = styled.span`
    font-size: 0.75rem;
    color: var(--ds-color-neutral-text-subtle);
`

const AvatarSlot = styled.span`
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: ${ICON_SIZE}px;
    height: ${ICON_SIZE}px;

    /* Avatars are a little bigger than icons but must not push the row's
       alignment, so they overflow the icon slot symmetrically. */
    .ds-avatar {
        --ds-size: 28px;
        width: 28px;
        height: 28px;
        font-size: 0.75rem;
    }

    img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: 50%;
    }
`

const SettingsPanel = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 220px;
`

const PanelHeading = styled.span`
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--ds-color-neutral-text-subtle);
`

const Badge = styled.span`
    margin-left: auto;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 0.65rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    background: var(--ds-color-neutral-surface-active);
    color: var(--ds-color-neutral-text-subtle);
`

// When collapsed there's no visible text, so the tooltip doubles as the
// accessible name (type="labelledby"). When expanded, the visible label does
// that job and the tooltip is dropped.
const WithTooltip = ({ show, label, children }: { show: boolean; label: string; children: React.ReactElement }) =>
    show ? (
        <Tooltip content={label} placement="right" type="labelledby">
            {children}
        </Tooltip>
    ) : (
        children
    )

type NavItem = {
    to: string
    label: string
    icon: React.ReactNode
    badge?: string
    end?: boolean
}

// `end` keeps Home from matching every route; the others stay active on
// their sub-pages too (e.g. /map/fantasy highlights Maps).
const HOME: NavItem = { to: '/', label: 'Home', icon: <HomeIcon color="currentColor" size={ICON_SIZE} />, end: true }

const TOOLS: NavItem[] = [
    { to: '/map', label: 'Maps', icon: <MapIcon color="currentColor" size={ICON_SIZE} /> },
    { to: '/name-generator', label: 'Name generator', icon: <DiceIcon color="currentColor" size={ICON_SIZE} /> },
    {
        to: '/name-synth',
        label: 'Name synth',
        icon: <RefreshIcon color="currentColor" size={ICON_SIZE} />,
        badge: 'Beta',
    },
    { to: '/soundscape', label: 'Soundscape', icon: <NoteIcon color="currentColor" size={ICON_SIZE} /> },
    { to: '/shop', label: 'Shops', icon: <CartIcon color="currentColor" size={ICON_SIZE} /> },
]

type Scheme = 'light' | 'dark' | 'auto'
const THEME_LABELS: Record<Scheme, string> = { light: 'Light', dark: 'Dark', auto: 'System' }
const THEME_ICONS: Record<Scheme, React.ReactNode> = {
    light: <ThemeIcon color="currentColor" size={ICON_SIZE} />,
    dark: <MoonIcon color="currentColor" size={ICON_SIZE} />,
    auto: <SystemIcon color="currentColor" size={ICON_SIZE} />,
}

const SettingsMenu = ({ collapsed }: { collapsed: boolean }) => {
    const { colorScheme, setColorScheme } = useTheme()

    return (
        <Popover.TriggerContext>
            {/* No Tooltip here: it takes over the trigger's popovertarget, so
                the panel would never open. aria-label names it instead. */}
            <Popover.Trigger inline asChild>
                <NavItemButton type="button" aria-label={collapsed ? 'Settings' : undefined}>
                    <SettingsIcon color="currentColor" size={ICON_SIZE} />
                    {!collapsed && <span>Settings</span>}
                </NavItemButton>
            </Popover.Trigger>
            <Popover placement="right-end" data-size="sm">
                <SettingsPanel>
                    <PanelHeading id="theme-heading">Theme</PanelHeading>
                    <ToggleGroup
                        aria-labelledby="theme-heading"
                        data-size="sm"
                        value={colorScheme}
                        onChange={(value) => setColorScheme(value as Scheme)}
                    >
                        {(Object.keys(THEME_LABELS) as Scheme[]).map((scheme) => (
                            <ToggleGroup.Item key={scheme} value={scheme}>
                                {THEME_ICONS[scheme]}
                                {THEME_LABELS[scheme]}
                            </ToggleGroup.Item>
                        ))}
                    </ToggleGroup>
                </SettingsPanel>
            </Popover>
        </Popover.TriggerContext>
    )
}

const ProfileMenu = ({ collapsed }: { collapsed: boolean }) => {
    const { user, loading, isAdmin, signInWithGoogle, signOut } = useAuth()
    const navigate = useNavigate()

    // Signed out: one click straight to Google, then back to this page.
    if (!user) {
        return (
            <WithTooltip show={collapsed} label="Log in">
                <NavItemButton
                    type="button"
                    disabled={loading}
                    aria-busy={loading}
                    onClick={() => signInWithGoogle(window.location.href)}
                >
                    <UserIcon color="currentColor" size={ICON_SIZE} />
                    {!collapsed && <span>Log in</span>}
                </NavItemButton>
            </WithTooltip>
        )
    }

    const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email || 'Account'
    const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture

    return (
        <Dropdown.TriggerContext>
            {/* No Tooltip — see SettingsMenu. */}
            <Dropdown.Trigger inline asChild>
                <NavItemButton type="button" aria-label={collapsed ? `Account: ${name}` : undefined}>
                    <AvatarSlot>
                        <Avatar aria-hidden initials={name.charAt(0).toUpperCase()}>
                            {avatarUrl && <img src={avatarUrl} alt="" referrerPolicy="no-referrer" />}
                        </Avatar>
                    </AvatarSlot>
                    {!collapsed && (
                        <ProfileText>
                            <span>{name}</span>
                            {user.email && user.email !== name && <ProfileEmail>{user.email}</ProfileEmail>}
                        </ProfileText>
                    )}
                </NavItemButton>
            </Dropdown.Trigger>
            <Dropdown placement="right-end" data-size="sm">
                <Dropdown.Heading>{name}</Dropdown.Heading>
                <Dropdown.List>
                    {isAdmin && (
                        <Dropdown.Item>
                            <Dropdown.Button onClick={() => navigate('/admin')}>Admin</Dropdown.Button>
                        </Dropdown.Item>
                    )}
                    <Dropdown.Item>
                        <Dropdown.Button onClick={() => signOut()}>Log out</Dropdown.Button>
                    </Dropdown.Item>
                </Dropdown.List>
            </Dropdown>
        </Dropdown.TriggerContext>
    )
}

export const SideNavigation = ({ ...props }) => {
    const [expanded, setExpanded] = useState(() => localStorage.getItem(STORAGE_KEY) === 'true')

    // Each page renders its own SideNavigation, so the preference lives in
    // localStorage to survive navigation as well as reloads.
    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, String(expanded))
    }, [expanded])

    const collapsed = !expanded

    const renderItem = (item: NavItem) => (
        <WithTooltip key={item.to} show={collapsed} label={item.label}>
            <NavItemLink to={item.to} end={item.end}>
                {item.icon}
                {expanded && (
                    <>
                        <span>{item.label}</span>
                        {item.badge && <Badge>{item.badge}</Badge>}
                    </>
                )}
            </NavItemLink>
        </WithTooltip>
    )

    return (
        <NavContainer aria-label="Main" $expanded={expanded} {...props}>
            <Brand>
                <BrandMark aria-hidden>T</BrandMark>
                {expanded ? <BrandName>Tablemaster</BrandName> : <span className="ds-sr-only">Tablemaster</span>}
            </Brand>

            {renderItem(HOME)}

            {expanded ? <GroupLabel>Tools</GroupLabel> : <Divider />}
            {TOOLS.map(renderItem)}

            <Spacer />

            <WithTooltip show={collapsed} label="Expand menu">
                <NavItemButton type="button" aria-expanded={expanded} onClick={() => setExpanded((e) => !e)}>
                    <SidebarIcon color="currentColor" size={ICON_SIZE} />
                    {expanded && <span>Collapse menu</span>}
                </NavItemButton>
            </WithTooltip>

            <Divider />
            <SettingsMenu collapsed={collapsed} />
            <ProfileMenu collapsed={collapsed} />
        </NavContainer>
    )
}
