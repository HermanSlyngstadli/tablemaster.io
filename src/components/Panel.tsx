import React from 'react'
import { Link } from 'react-router-dom'
import styled from 'styled-components'

/*
 * Panel: white, 1px Hairline border, 8px corners, 20px 24px padding, no shadow.
 * Never put a panel inside another panel.
 */
export const Panel = styled.section`
    box-sizing: border-box;
    padding: 20px 24px;
    background: var(--tm-surface);
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-panel);
    color: var(--tm-ink);
    min-width: 0;

    @media (max-width: 767px) {
        padding: var(--tm-space-lg);
    }
`

const PanelHeaderRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--tm-space-md);
    flex-wrap: wrap;
    margin-bottom: var(--tm-space-lg);
`

export const PanelTitle = styled.h2`
    margin: 0;
    font: var(--tm-type-title);
`

/** A panel's heading (Title style) with optional actions on the right. */
export const PanelHeader = ({
    title,
    level = 2,
    id,
    children,
}: {
    title: React.ReactNode
    level?: 2 | 3
    id?: string
    children?: React.ReactNode
}) => (
    <PanelHeaderRow>
        <PanelTitle as={`h${level}`} id={id}>
            {title}
        </PanelTitle>
        {children}
    </PanelHeaderRow>
)

/*
 * A whole panel that is one link, such as a shop or a tool. Its heading is the
 * link text, so it takes the link colour (The Blue Means Key Rule).
 */
export const LinkPanel = styled(Link)`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
    height: 100%;
    box-sizing: border-box;
    padding: 20px 24px;
    background: var(--tm-surface);
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-panel);
    color: var(--tm-ink);
    text-decoration: none;

    & :is(h2, h3) {
        margin: 0;
        font: var(--tm-type-title);
        color: var(--tm-key);
    }

    &:hover {
        border-color: var(--tm-hairline-strong);
    }

    &:hover :is(h2, h3) {
        text-decoration: underline;
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }

    @media (max-width: 767px) {
        padding: var(--tm-space-lg);
    }
`

/** A list of link panels that wraps into as many columns as fit. */
export const PanelGrid = styled.ul<{ $min?: number }>`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(${(p) => p.$min ?? 260}px, 1fr));
    gap: var(--tm-space-lg);
    margin: 0;
    padding: 0;
    list-style: none;
`
