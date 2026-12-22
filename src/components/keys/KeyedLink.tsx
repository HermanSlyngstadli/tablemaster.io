import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import styled from 'styled-components'
import { KeyedEntry, keyAccessibleName, keyCode } from './keys'
import { KeyPreview } from './KeyPreview'

/*
 * Keyed link (DESIGN.md's signature element): "N12 Mirandir".
 *
 * Key Wash chip with a Key Line border and 4px corners. The key is Bold in
 * Dungeon Map Blue with lining tabular figures; the name follows in Medium Ink
 * and is cut off with an ellipsis. In dark (run) mode the same tokens become
 * Night Key on Night Key Wash.
 *
 * On devices with a mouse, hovering (or focusing it from the keyboard) opens a
 * preview after a short pause.
 */

const Chip = styled(Link)<{ $dense: boolean }>`
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    max-width: 100%;
    box-sizing: border-box;
    padding: 1px 8px 2px 6px;
    vertical-align: baseline;
    background: var(--tm-key-wash);
    border: 1px solid var(--tm-key-line);
    border-radius: var(--tm-radius-key);
    color: var(--tm-ink);
    font: var(--tm-type-key);
    /* Run mode sets --tm-key-size so keys grow with its larger text */
    font-size: ${(p) => (p.$dense ? '15px' : 'var(--tm-key-size, 16px)')};
    line-height: 1.4;
    text-decoration: none;
    white-space: nowrap;

    &:hover {
        background: var(--tm-key-wash-hover);
        border-color: var(--tm-key-line-hover);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
`

const Code = styled.span`
    flex-shrink: 0;
    color: var(--tm-key);
    font-weight: 700;
    letter-spacing: var(--tm-type-key-tracking);
    font-variant-numeric: var(--tm-numerals);
`

const Name = styled.span`
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 500;
`

const OPEN_DELAY = 350
const CLOSE_DELAY = 150

type KeyedLinkProps = {
    entry: KeyedEntry
    /** 15px, for dense lists and tables. */
    dense?: boolean
    /** Turn off the hover preview, for example inside another preview. */
    preview?: boolean
}

export const KeyedLink = ({ entry, dense = false, preview = true }: KeyedLinkProps) => {
    const anchorRef = useRef<HTMLAnchorElement>(null)
    const openTimer = useRef<number>()
    const closeTimer = useRef<number>()
    const [open, setOpen] = useState(false)
    const previewId = useId()

    const clearTimers = () => {
        window.clearTimeout(openTimer.current)
        window.clearTimeout(closeTimer.current)
    }

    const scheduleOpen = useCallback((delay: number) => {
        clearTimers()
        openTimer.current = window.setTimeout(() => setOpen(true), delay)
    }, [])

    const scheduleClose = useCallback(() => {
        clearTimers()
        closeTimer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY)
    }, [])

    useEffect(() => clearTimers, [])

    const canPreview = preview && (entry.description || entry.tags?.length || entry.usedIn?.length)

    const handlers = canPreview
        ? {
              onPointerEnter: (e: React.PointerEvent) => {
                  if (e.pointerType === 'mouse') scheduleOpen(OPEN_DELAY)
              },
              onPointerLeave: (e: React.PointerEvent) => {
                  if (e.pointerType === 'mouse') scheduleClose()
              },
              onFocus: (e: React.FocusEvent<HTMLAnchorElement>) => {
                  if (e.currentTarget.matches(':focus-visible')) scheduleOpen(0)
              },
              onBlur: scheduleClose,
              onKeyDown: (e: React.KeyboardEvent) => {
                  if (e.key === 'Escape' && open) {
                      e.stopPropagation()
                      clearTimers()
                      setOpen(false)
                  }
              },
          }
        : {}

    return (
        <>
            <Chip
                ref={anchorRef}
                to={entry.to}
                $dense={dense}
                aria-label={keyAccessibleName(entry)}
                aria-describedby={open ? previewId : undefined}
                {...handlers}
            >
                <Code>{keyCode(entry)}</Code>
                <Name>{entry.name}</Name>
            </Chip>
            {open && anchorRef.current && (
                <KeyPreview
                    id={previewId}
                    entry={entry}
                    anchor={anchorRef.current}
                    onPointerEnter={clearTimers}
                    onPointerLeave={scheduleClose}
                    onDismiss={() => {
                        clearTimers()
                        setOpen(false)
                    }}
                />
            )}
        </>
    )
}
