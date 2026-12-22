import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import styled, { css } from 'styled-components'
import { Avatar, Dropdown, Popover, ToggleGroup } from '@digdir/designsystemet-react'
import { Library } from 'lucide-react'
import { SettingsIcon } from '../icons/SettingsIcon'
import { LIBRARY_PANEL_ID } from '../library/LibraryPanel'
import { UserIcon } from '../icons/UserIcon'
import { MoonIcon, SystemIcon, ThemeIcon } from '../icons/ThemeIcon'
import { useAuth } from '../../contexts/AuthContext'
import { useTheme } from '../../contexts/ThemeContext'

const ICON_SIZE = 20

const Header = styled.header`
    grid-area: header;
    display: flex;
    align-items: center;
    gap: var(--tm-space-md);
    height: var(--tm-header-height);
    padding: 0 var(--tm-space-lg) 0 0;
    box-sizing: border-box;
    background: var(--tm-plum);
    color: var(--tm-on-plum);
    border-bottom: 1px solid var(--tm-plum-line);

    @media (max-width: 767px) {
        padding: 0 var(--tm-space-sm) 0 var(--tm-space-lg);
    }
`

// The brand sits above the rail, so on desktop and tablet it takes the rail's width.
const Brand = styled(Link)`
    display: flex;
    align-items: center;
    gap: var(--tm-space-md);
    height: 100%;
    padding-left: calc((var(--tm-rail-width) - 32px) / 2);
    color: var(--tm-on-plum);
    text-decoration: none;
    font: 700 20px / 1 var(--tm-font);
    letter-spacing: -0.005em;
    white-space: nowrap;

    &:focus-visible {
        outline: 2px solid var(--tm-on-plum);
        outline-offset: -4px;
        border-radius: var(--tm-radius-control);
    }

    @media (max-width: 1279px) {
        padding-left: calc((64px - 32px) / 2);
    }

    @media (max-width: 767px) {
        padding-left: 0;
    }
`

const BrandMark = styled.span`
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: var(--tm-radius-control);
    background: var(--tm-on-plum);
    color: var(--tm-plum);
    font-size: 18px;
`

const Spacer = styled.div`
    flex: 1;
`

const headerButton = css`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--tm-space-sm);
    min-width: 40px;
    height: 40px;
    padding: 0 var(--tm-space-sm);
    box-sizing: border-box;
    border: none;
    border-radius: var(--tm-radius-control);
    background: transparent;
    color: var(--tm-on-plum-muted);
    font: var(--tm-type-ui);
    cursor: pointer;

    &:hover {
        background: var(--tm-plum-raised);
        color: var(--tm-on-plum);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-on-plum);
        outline-offset: 2px;
    }

    &:disabled {
        opacity: 0.6;
        cursor: default;
    }

    @media (max-width: 1279px) {
        min-width: 44px;
        height: 44px;
    }
`

// styled-components 5 only forwards attributes it knows, and it doesn't know
// React 19's popoverTarget. Without this the menus lose their link to the
// popover and never open.
const HeaderButton = styled.button.withConfig({
    shouldForwardProp: (prop, defaultValidatorFn) => (prop as string) === 'popoverTarget' || defaultValidatorFn(prop),
})`
    ${headerButton}
`

const AvatarSlot = styled.span`
    display: grid;
    place-items: center;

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
    gap: var(--tm-space-sm);
    min-width: 220px;
`

type Scheme = 'light' | 'dark' | 'auto'
const THEME_LABELS: Record<Scheme, string> = { light: 'Light', dark: 'Dark', auto: 'System' }
const THEME_ICONS: Record<Scheme, React.ReactNode> = {
    light: <ThemeIcon color="currentColor" size={ICON_SIZE} />,
    dark: <MoonIcon color="currentColor" size={ICON_SIZE} />,
    auto: <SystemIcon color="currentColor" size={ICON_SIZE} />,
}

const SettingsMenu = () => {
    const { colorScheme, setColorScheme } = useTheme()

    return (
        <Popover.TriggerContext>
            <Popover.Trigger inline asChild>
                <HeaderButton type="button" aria-label="Settings">
                    <SettingsIcon color="currentColor" size={ICON_SIZE} />
                </HeaderButton>
            </Popover.Trigger>
            <Popover placement="bottom-end" data-size="sm">
                <SettingsPanel>
                    <span className="tm-label" id="theme-heading">
                        Theme
                    </span>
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

const ProfileMenu = () => {
    const { user, loading, isAdmin, signInWithGoogle, signOut } = useAuth()
    const navigate = useNavigate()

    // Signed out: one click straight to Google, then back to this page.
    if (!user) {
        return (
            <HeaderButton
                type="button"
                disabled={loading}
                aria-busy={loading}
                onClick={() => signInWithGoogle(window.location.href)}
            >
                <UserIcon color="currentColor" size={ICON_SIZE} />
                <span>Log in</span>
            </HeaderButton>
        )
    }

    const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email || 'Account'
    const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture

    return (
        <Dropdown.TriggerContext>
            {/* Popover.Trigger, not Dropdown.Trigger: in Designsystemet 1.9 the
                Dropdown one drops asChild and nests our button in its own. */}
            <Popover.Trigger inline asChild>
                <HeaderButton type="button" aria-label={`Account: ${name}`}>
                    <AvatarSlot>
                        <Avatar aria-hidden initials={name.charAt(0).toUpperCase()}>
                            {avatarUrl && <img src={avatarUrl} alt="" referrerPolicy="no-referrer" />}
                        </Avatar>
                    </AvatarSlot>
                </HeaderButton>
            </Popover.Trigger>
            <Dropdown placement="bottom-end" data-size="sm">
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

const LibraryToggle = styled(HeaderButton)`
    &[aria-expanded='true'] {
        background: var(--tm-plum-line);
        color: var(--tm-on-plum);
    }
`

type AppHeaderProps = {
    /** The library toggle; left out where the library is a page (phones, /library). */
    library?: { open: boolean; onToggle: () => void }
}

export const AppHeader = ({ library }: AppHeaderProps) => (
    <Header>
        <Brand to="/">
            <BrandMark aria-hidden>T</BrandMark>
            TableMaster
        </Brand>
        {/* Campaign switcher, search and the Run button arrive with campaigns, the library and run mode. */}
        <Spacer />
        {library && (
            <LibraryToggle
                id="library-toggle"
                type="button"
                aria-expanded={library.open}
                aria-controls={library.open ? LIBRARY_PANEL_ID : undefined}
                onClick={library.onToggle}
            >
                <Library size={20} aria-hidden />
                <span>Library</span>
            </LibraryToggle>
        )}
        <SettingsMenu />
        <ProfileMenu />
    </Header>
)
