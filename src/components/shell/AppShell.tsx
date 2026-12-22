import React, { Suspense, useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation, useMatch } from 'react-router-dom'
import styled, { css } from 'styled-components'
import { AppHeader } from './AppHeader'
import { ToolRail } from './ToolRail'
import { LibraryPanel } from '../library/LibraryPanel'
import { TOOL_PANEL_LAYER_ID } from '../ToolPanel'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useAuth } from '../../contexts/AuthContext'

const DOCK_KEY = 'library-docked'

/*
 * The frame around every tool: plum header on top, plum rail on the left
 * (a bottom tab bar on phones), and the work area on Stone. Only the work
 * area scrolls, so the frame stays put.
 */
const Frame = styled.div<{ $docked: boolean }>`
    display: grid;
    grid-template-areas:
        'header header'
        'rail work';
    grid-template-columns: var(--tm-rail-width) minmax(0, 1fr);

    /* Desktop with the library docked: a third, 320px column */
    ${(p) =>
        p.$docked &&
        css`
            grid-template-areas:
                'header header header'
                'rail work library';
            grid-template-columns: var(--tm-rail-width) minmax(0, 1fr) 320px;
        `}
    grid-template-rows: var(--tm-header-height) minmax(0, 1fr);
    height: 100vh;
    height: 100dvh;
    width: 100%;
    background: var(--tm-ground);
    color: var(--tm-ink);

    @media (max-width: 1279px) {
        grid-template-columns: 64px minmax(0, 1fr);
    }

    @media (max-width: 767px) {
        grid-template-areas:
            'header'
            'work'
            'rail';
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: var(--tm-header-height) minmax(0, 1fr) auto;
    }
`

// The work area's frame: it holds the scrolling page and, over it, the layer
// tool-in-tool panels open in, so a panel stays put while the page scrolls.
const WorkFrame = styled.main`
    grid-area: work;
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
`

const Work = styled.div`
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;

    &:focus {
        outline: none;
    }
`

const PanelLayer = styled.div`
    position: absolute;
    inset: 0;
    z-index: 20;
    pointer-events: none;

    &:empty {
        display: none;
    }

    & > * {
        pointer-events: auto;
    }
`

const SkipLink = styled.a`
    position: absolute;
    top: var(--tm-space-sm);
    left: var(--tm-space-sm);
    z-index: 100;
    padding: var(--tm-space-sm) var(--tm-space-lg);
    border-radius: var(--tm-radius-control);
    background: var(--tm-surface);
    color: var(--tm-ink);
    font: var(--tm-type-ui);
    transform: translateY(-200%);

    &:focus {
        transform: none;
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }
`

const Loading = styled.div`
    padding: var(--tm-space-2xl);
    color: var(--tm-ink-muted);
`

export type LibraryMode = 'dock' | 'overlay' | 'page'

export const AppShell = () => {
    const isDesktop = useMediaQuery('(min-width: 1280px)')
    const isPhone = useMediaQuery('(max-width: 767px)')
    const mode: LibraryMode = isDesktop ? 'dock' : isPhone ? 'page' : 'overlay'
    const location = useLocation()
    // The library page already shows everything the panel would.
    const onLibraryPage = useMatch('/library') !== null

    const { user } = useAuth()

    // On desktop the library is docked for signed-in users until they close it,
    // and that choice is remembered. Signed out it only holds a sign-in prompt,
    // so it starts closed. The tablet overlay always starts closed.
    const [dockChoice, setDockChoice] = useState<boolean | null>(() => {
        const saved = localStorage.getItem(DOCK_KEY)
        return saved === null ? null : saved === 'true'
    })
    const docked = dockChoice ?? !!user
    const setDocked = useCallback(
        (update: (docked: boolean) => boolean) => {
            const next = update(docked)
            setDockChoice(next)
            localStorage.setItem(DOCK_KEY, String(next))
        },
        [docked]
    )
    const [overlayOpen, setOverlayOpen] = useState(false)

    // Following a link in the overlay closes it.
    useEffect(() => setOverlayOpen(false), [location.pathname])

    const open = !onLibraryPage && (mode === 'dock' ? docked : mode === 'overlay' && overlayOpen)

    const toggleLibrary = useCallback(() => {
        if (mode === 'dock') setDocked((d) => !d)
        else setOverlayOpen((o) => !o)
    }, [mode, setDocked])

    const closeLibrary = useCallback(() => {
        if (mode === 'dock') setDocked(() => false)
        else {
            setOverlayOpen(false)
            // Back to the button that opened it
            document.getElementById('library-toggle')?.focus()
        }
    }, [mode, setDocked])

    return (
        <Frame $docked={mode === 'dock' && open}>
            <SkipLink href="#work">Skip to content</SkipLink>
            <AppHeader library={mode === 'page' || onLibraryPage ? undefined : { open, onToggle: toggleLibrary }} />
            <ToolRail />
            <WorkFrame>
                <Work id="work" tabIndex={-1}>
                    {/* Inside the frame, so the header and rail stay while a page loads */}
                    <Suspense fallback={<Loading role="status">Loading…</Loading>}>
                        <Outlet />
                    </Suspense>
                </Work>
                <PanelLayer id={TOOL_PANEL_LAYER_ID} />
            </WorkFrame>
            {open && <LibraryPanel overlay={mode === 'overlay'} onClose={closeLibrary} />}
        </Frame>
    )
}
