import React from 'react'
import styled from 'styled-components'
import { KEY_CATEGORIES, KeyCategory } from './keys'

/*
 * Key badge: a 26px square with the category letter, Key Wash fill and
 * Dungeon Map Blue text. Marks a category in lists, headings and previews.
 */
const Badge = styled.span`
    display: inline-grid;
    place-items: center;
    flex-shrink: 0;
    width: 26px;
    height: 26px;
    border-radius: var(--tm-radius-key);
    background: var(--tm-key-wash);
    color: var(--tm-key);
    font: var(--tm-type-key);
    font-size: 14px;
    line-height: 1;
`

/** Decorative by default; pass `labelled` when nothing next to it names the category. */
export const KeyBadge = ({ category, labelled = false }: { category: KeyCategory; labelled?: boolean }) =>
    labelled ? (
        <Badge role="img" aria-label={KEY_CATEGORIES[category].singular}>
            {category}
        </Badge>
    ) : (
        <Badge aria-hidden>{category}</Badge>
    )
