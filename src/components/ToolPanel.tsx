import React, { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styled, { css } from 'styled-components'
import { X } from 'lucide-react'
import { useMediaQuery } from '../hooks/useMediaQuery'

/*
 * Tool-in-tool panel (DESIGN.md): one tool used inside another, such as the
 * name generator inside the map generator.
 *   desktop and tablet  a side panel over the right of the host tool, which
 *                       stays usable beside it (not modal)
 *   phone               a bottom sheet over a dimmed screen
 * Never a modal dialog in the middle of the screen. The footer always says
 * what will be saved ("Saves as L10 Sunnivik").
 *
 * It renders into the shell's panel layer over the work area, so it stays put
 * while the page scrolls and never covers the library dock.
 */

/** The shell renders an element with this id over the work area. */
export const TOOL_PANEL_LAYER_ID = 'tool-panel-layer'

const Side = css`
    position: absolute;
    z-index: 20;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(400px, calc(100% - 48px));
    border-left: 1px solid var(--tm-hairline);
    box-shadow: var(--tm-shadow-slide-over);
`

const Sheet = css`
    position: fixed;
    z-index: 60;
    left: 0;
    right: 0;
    bottom: 0;
    max-height: min(85vh, calc(100% - 48px));
    border-radius: var(--tm-radius-sheet) var(--tm-radius-sheet) 0 0;
    box-shadow: var(--tm-shadow-sheet);
    padding-bottom: env(safe-area-inset-bottom);
`

const Frame = styled.section<{ $sheet: boolean }>`
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    background: var(--tm-surface);
    color: var(--tm-ink);
    ${(p) => (p.$sheet ? Sheet : Side)}
`

const Scrim = styled.div`
    position: fixed;
    z-index: 59;
    inset: 0;
    background: var(--tm-scrim);
`

// The sheet's grab handle: decoration that says "this slides up from below".
const Handle = styled.div`
    align-self: center;
    width: 40px;
    height: 4px;
    margin-top: var(--tm-space-sm);
    border-radius: 2px;
    background: var(--tm-hairline-strong);
`

const Header = styled.header`
    display: flex;
    align-items: flex-start;
    gap: var(--tm-space-sm);
    padding: var(--tm-space-md) var(--tm-space-md) var(--tm-space-md) var(--tm-space-lg);
    border-bottom: 1px solid var(--tm-hairline);
`

const Titles = styled.div`
    flex: 1;
    min-width: 0;

    h2 {
        margin: 0;
        font: var(--tm-type-title);
        outline: none;
    }
`

const Eyebrow = styled.p`
    margin: 0 0 2px;
    font: var(--tm-type-label);
    letter-spacing: var(--tm-type-label-tracking);
    text-transform: uppercase;
    color: var(--tm-ink-muted);
`

const CloseButton = styled.button`
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    border: none;
    border-radius: var(--tm-radius-control);
    background: transparent;
    color: var(--tm-ink-muted);
    cursor: pointer;

    &:hover {
        background: var(--tm-surface-hover);
        color: var(--tm-ink);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }
`

const Body = styled.div`
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: var(--tm-space-lg);
`

const Footer = styled.footer`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-md);
    padding: var(--tm-space-md) var(--tm-space-lg) var(--tm-space-lg);
    border-top: 1px solid var(--tm-hairline);
    background: var(--tm-surface);
`

type ToolPanelProps = {
    title: string
    /** The host tool's context, above the title ("Map generator · Town"). */
    eyebrow?: string
    onClose: () => void
    /** What will be saved and the buttons that save it. */
    footer: React.ReactNode
    children: React.ReactNode
    /** Where focus goes on close if the control that opened it is gone (saving replaced it). */
    fallbackFocus?: () => HTMLElement | null
}

export const ToolPanel = ({ title, eyebrow, onClose, footer, children, fallbackFocus }: ToolPanelProps) => {
    const sheet = useMediaQuery('(max-width: 767px)')
    const titleId = useId()
    const heading = useRef<HTMLHeadingElement>(null)
    const frame = useRef<HTMLElement>(null)
    const closeRef = useRef(onClose)
    closeRef.current = onClose
    const fallbackRef = useRef(fallbackFocus)
    fallbackRef.current = fallbackFocus

    // Focus moves to the panel's title on open and back to whatever opened it
    // on close, so keyboard and screen reader users follow the panel.
    useEffect(() => {
        const opener = document.activeElement as HTMLElement | null
        heading.current?.focus()
        return () => {
            if (opener?.isConnected) opener.focus()
            else fallbackRef.current?.()?.focus()
        }
    }, [])

    // Escape closes it from anywhere inside, and from anywhere on a phone,
    // where the sheet covers the screen.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return
            if (!sheet && !frame.current?.contains(document.activeElement)) return
            e.preventDefault()
            closeRef.current()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [sheet])

    const [layer] = useState(() => document.getElementById(TOOL_PANEL_LAYER_ID))

    const panel = (
        <>
            {sheet && <Scrim onClick={onClose} aria-hidden />}
            <Frame ref={frame} $sheet={sheet} role="dialog" aria-modal={sheet} aria-labelledby={titleId}>
                {sheet && <Handle aria-hidden />}
                <Header>
                    <Titles>
                        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
                        <h2 id={titleId} ref={heading} tabIndex={-1}>
                            {title}
                        </h2>
                    </Titles>
                    <CloseButton type="button" onClick={onClose} aria-label={`Close ${title.toLowerCase()}`}>
                        <X size={20} aria-hidden />
                    </CloseButton>
                </Header>
                <Body>{children}</Body>
                <Footer>{footer}</Footer>
            </Frame>
        </>
    )
    return layer ? createPortal(panel, layer) : panel
}

/** "Saves as L10 Sunnivik": the key it will get, then the name. */
const SavesAsLine = styled.p`
    margin: 0;
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 0 var(--tm-space-sm);
    font: var(--tm-type-ui);
    color: var(--tm-ink-muted);

    b {
        font: var(--tm-type-key);
        font-variant-numeric: var(--tm-numerals);
        color: var(--tm-key);
    }

    strong {
        font-weight: 600;
        color: var(--tm-ink);
        overflow-wrap: anywhere;
    }
`

export const SavesAs = ({ code, name, empty }: { code: string | null; name: string; empty: string }) => (
    <SavesAsLine aria-live="polite">
        {name.trim() ? (
            <>
                Saves as {code ? <b>{code}</b> : 'a new key'} <strong>{name.trim()}</strong>
            </>
        ) : (
            empty
        )}
    </SavesAsLine>
)

export const PanelActions = styled.div`
    display: flex;
    gap: var(--tm-space-sm);
    flex-wrap: wrap;
`
