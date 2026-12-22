import React, { useEffect, useRef } from 'react'
import { Link, useMatch } from 'react-router-dom'
import styled, { css } from 'styled-components'
import { Maximize2, X } from 'lucide-react'
import { useCampaign } from '../../contexts/CampaignContext'
import { Button } from '../Button'
import { LibraryBrowser } from './LibraryBrowser'

/*
 * The campaign library beside the work area.
 *   dock     desktop: a 320px column on the right, flat, Hairline border
 *   overlay  tablet: slides over a dimmed work area; it floats, so it gets
 *            the Slide-over shadow. Escape or the scrim closes it.
 * Phones open the library as a page from the tab bar instead.
 */

export const LIBRARY_PANEL_ID = 'library-panel'

const Aside = styled.aside<{ $overlay: boolean }>`
    display: flex;
    flex-direction: column;
    min-height: 0;
    box-sizing: border-box;
    background: var(--tm-surface);
    color: var(--tm-ink);

    ${(p) =>
        p.$overlay
            ? css`
                  position: fixed;
                  z-index: 50;
                  top: var(--tm-header-height);
                  right: 0;
                  bottom: 0;
                  width: min(380px, calc(100vw - 64px));
                  box-shadow: var(--tm-shadow-slide-over);
              `
            : css`
                  grid-area: library;
                  border-left: 1px solid var(--tm-hairline);
              `}
`

const Scrim = styled.div`
    position: fixed;
    z-index: 49;
    inset: var(--tm-header-height) 0 0 0;
    background: var(--tm-scrim);
`

const Header = styled.div`
    display: flex;
    align-items: center;
    gap: var(--tm-space-sm);
    padding: var(--tm-space-md) var(--tm-space-md) var(--tm-space-md) var(--tm-space-lg);
    border-bottom: 1px solid var(--tm-hairline);
`

const TitleBlock = styled.div`
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;

    h2 {
        margin: 0;
        font: var(--tm-type-title);
        font-size: 19px;
    }

    span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
`

const Body = styled.div`
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: var(--tm-space-lg);
`

const IconLink = styled(Link)`
    display: inline-grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: var(--tm-radius-control);
    color: var(--tm-ink-muted);

    &:hover {
        background: var(--tm-ground-deep);
        color: var(--tm-ink);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }

    @media (max-width: 1279px) {
        width: 44px;
        height: 44px;
    }
`

type LibraryPanelProps = {
    overlay: boolean
    onClose: () => void
}

export const LibraryPanel = ({ overlay, onClose }: LibraryPanelProps) => {
    const { campaign } = useCampaign()
    const closeRef = useRef<HTMLButtonElement>(null)
    const entryMatch = useMatch('/library/:code')

    // As an overlay it takes focus when it opens, and Escape closes it.
    useEffect(() => {
        if (!overlay) return
        closeRef.current?.focus()
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
    }, [overlay, onClose])

    return (
        <>
            {overlay && <Scrim onClick={onClose} aria-hidden />}
            <Aside id={LIBRARY_PANEL_ID} $overlay={overlay} aria-labelledby="library-panel-title">
                <Header>
                    <TitleBlock>
                        <h2 id="library-panel-title">Library</h2>
                        {campaign && <span className="tm-label">{campaign.name}</span>}
                    </TitleBlock>
                    <IconLink to="/library" aria-label="Open the library page" title="Open the library page">
                        <Maximize2 size={18} aria-hidden />
                    </IconLink>
                    <Button
                        ref={closeRef}
                        variant="ghost"
                        icon
                        onClick={onClose}
                        aria-label="Close the library"
                        title="Close the library"
                        style={{ border: 'none' }}
                    >
                        <X size={20} aria-hidden />
                    </Button>
                </Header>
                <Body>
                    <LibraryBrowser compact selectedCode={entryMatch?.params.code?.toUpperCase()} />
                </Body>
            </Aside>
        </>
    )
}
