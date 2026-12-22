import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styled from 'styled-components'
import { ButtonLink } from '../Button'
import { KeyBadge } from './KeyBadge'
import { KEY_CATEGORIES, KeyedEntry, keyCode } from './keys'

/*
 * The preview a keyed link opens on hover: tags, a one-line description,
 * where the entry is used and "Open in library". It floats, so it is the one
 * place here with a shadow (Popover). Escape, scrolling and leaving it close it.
 */

const WIDTH = 320
const GAP = 8
const EDGE = 12

const Card = styled.div`
    position: fixed;
    z-index: 1000;
    width: ${WIDTH}px;
    max-width: calc(100vw - ${EDGE * 2}px);
    box-sizing: border-box;
    padding: var(--tm-space-lg);
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-md);
    background: var(--tm-surface);
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-panel);
    box-shadow: var(--tm-shadow-popover);
    color: var(--tm-ink);
    font: var(--tm-type-ui);
    font-weight: 400;
    text-align: left;
    white-space: normal;
`

const Header = styled.div`
    display: flex;
    align-items: center;
    gap: var(--tm-space-sm);
    min-width: 0;
`

const Title = styled.div`
    display: flex;
    flex-direction: column;
    min-width: 0;
`

const Name = styled.span`
    font: var(--tm-type-title);
    font-size: 18px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`

const Category = styled.span`
    font: var(--tm-type-label);
    letter-spacing: var(--tm-type-label-tracking);
    text-transform: uppercase;
    color: var(--tm-ink-muted);
    font-variant-numeric: var(--tm-numerals);
`

const Tags = styled.ul`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-xs);
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        padding: 0 var(--tm-space-sm);
        border: 1px solid var(--tm-hairline);
        border-radius: var(--tm-radius-key);
        font-size: 14px;
        color: var(--tm-ink-muted);
    }
`

const Description = styled.p`
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`

const UsedIn = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xs);
    padding-top: var(--tm-space-md);
    border-top: 1px solid var(--tm-hairline);

    ul {
        margin: 0;
        padding: 0;
        list-style: none;
        font-size: 15px;
    }
`

type Position = { top: number; left: number }

const place = (anchor: HTMLElement, card: HTMLElement): Position => {
    const a = anchor.getBoundingClientRect()
    const h = card.offsetHeight
    const w = card.offsetWidth
    const below = a.bottom + GAP
    const top = below + h + EDGE > window.innerHeight && a.top - GAP - h > EDGE ? a.top - GAP - h : below
    const left = Math.min(Math.max(EDGE, a.left), window.innerWidth - w - EDGE)
    return { top, left }
}

type KeyPreviewProps = {
    id: string
    entry: KeyedEntry
    anchor: HTMLElement
    onPointerEnter: () => void
    onPointerLeave: () => void
    onDismiss: () => void
}

export const KeyPreview = ({ id, entry, anchor, onPointerEnter, onPointerLeave, onDismiss }: KeyPreviewProps) => {
    const cardRef = useRef<HTMLDivElement>(null)
    const [position, setPosition] = useState<Position | null>(null)

    // Rendered at the end of <body>, so carry over a colour scheme set on a
    // surrounding element (a dark run-mode area inside a light page).
    const scheme = anchor.closest('[data-color-scheme]')?.getAttribute('data-color-scheme') ?? undefined

    useLayoutEffect(() => {
        if (cardRef.current) setPosition(place(anchor, cardRef.current))
    }, [anchor])

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onDismiss()
        }
        // Following the link around on scroll is more distracting than useful.
        const onMove = (e: Event) => {
            if (!cardRef.current?.contains(e.target as Node)) onDismiss()
        }
        document.addEventListener('keydown', onKey)
        window.addEventListener('scroll', onMove, true)
        window.addEventListener('resize', onDismiss)
        return () => {
            document.removeEventListener('keydown', onKey)
            window.removeEventListener('scroll', onMove, true)
            window.removeEventListener('resize', onDismiss)
        }
    }, [onDismiss])

    const category = KEY_CATEGORIES[entry.category].singular

    return createPortal(
        <Card
            ref={cardRef}
            id={id}
            role="tooltip"
            data-color-scheme={scheme}
            style={position ?? { top: -9999, left: -9999 }}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            // The page scrolls inside the work area, not under this card, so a
            // wheel over the card would otherwise do nothing.
            onWheel={onDismiss}
        >
            <Header>
                <KeyBadge category={entry.category} />
                <Title>
                    <Name>{entry.name}</Name>
                    <Category>
                        {category} {entry.number} · {keyCode(entry)}
                    </Category>
                </Title>
            </Header>

            {entry.tags && entry.tags.length > 0 && (
                <Tags aria-label="Tags">
                    {entry.tags.map((tag) => (
                        <li key={tag}>{tag}</li>
                    ))}
                </Tags>
            )}

            {entry.description && <Description title={entry.description}>{entry.description}</Description>}

            {entry.usedIn && entry.usedIn.length > 0 && (
                <UsedIn>
                    <span className="tm-label">Used in</span>
                    <ul>
                        {entry.usedIn.map((place) => (
                            <li key={place}>{place}</li>
                        ))}
                    </ul>
                </UsedIn>
            )}

            {/* The keyed link already goes here, so this is for the mouse only. */}
            <ButtonLink to={entry.to} tabIndex={-1} style={{ alignSelf: 'flex-start' }}>
                Open in library
            </ButtonLink>
        </Card>,
        document.body
    )
}
