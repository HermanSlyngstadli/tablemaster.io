import React, { useId, useMemo, useState } from 'react'
import styled from 'styled-components'
import { Search } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useLibrary } from '../../contexts/LibraryContext'
import { toKeyedEntry } from '../../services/library'
import { KEY_CATEGORIES, KeyCategory, keyCode } from '../keys/keys'
import { KeyedLink } from '../keys/KeyedLink'
import { Button } from '../Button'
import { Notice } from '../Notice'

/*
 * Search, category chips and the list of keyed entries. Used by the docked
 * panel (compact) and the full library page.
 */

const CATEGORIES = Object.keys(KEY_CATEGORIES) as KeyCategory[]

const Wrapper = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-md);
    min-height: 0;
`

const SearchField = styled.label`
    position: relative;
    display: block;

    svg {
        position: absolute;
        left: 10px;
        top: 50%;
        transform: translateY(-50%);
        color: var(--tm-ink-muted);
        pointer-events: none;
    }

    input {
        width: 100%;
        height: 40px;
        box-sizing: border-box;
        padding: 0 12px 0 36px;
        border: 1px solid var(--tm-hairline-strong);
        border-radius: var(--tm-radius-control);
        background: var(--tm-surface);
        color: var(--tm-ink);
        font: var(--tm-type-ui);
        font-weight: 400;

        &::placeholder {
            color: var(--tm-ink-muted);
        }

        &:focus-visible {
            outline: 2px solid var(--tm-ink);
            outline-offset: 1px;
        }

        @media (max-width: 1279px) {
            height: 44px;
        }
    }
`

const Chips = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-xs);
`

// Selected filter chips are plum (DESIGN.md: Module Plum is for the frame,
// primary actions and selected filter chips).
const Chip = styled.button`
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-control);
    background: var(--tm-surface);
    color: var(--tm-ink);
    font: var(--tm-type-ui);
    font-size: 14px;
    cursor: pointer;

    .count {
        color: var(--tm-ink-muted);
        font-variant-numeric: var(--tm-numerals);
    }

    &:hover {
        background: var(--tm-ground-deep);
    }

    &[aria-pressed='true'] {
        background: var(--tm-action);
        border-color: var(--tm-action);
        color: var(--tm-on-action);

        .count {
            color: inherit;
            opacity: 0.8;
        }
    }

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }

    @media (max-width: 1279px) {
        height: 40px;
    }

    @media (max-width: 767px) {
        border-radius: var(--tm-radius-chip);
    }
`

const List = styled.ul`
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--tm-hairline);
`

// Two-line rows: the keyed link, then its description.
const Row = styled.li<{ $selected: boolean }>`
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px var(--tm-space-sm);
    border-bottom: 1px solid var(--tm-hairline);
    background: ${(p) => (p.$selected ? 'var(--tm-selected-wash)' : 'transparent')};
    box-shadow: ${(p) => (p.$selected ? 'inset 2px 0 0 var(--tm-key)' : 'none')};

    &:hover {
        background: ${(p) => (p.$selected ? 'var(--tm-selected-wash)' : 'var(--tm-surface-hover)')};
    }
`

const Description = styled.span<{ $compact: boolean }>`
    color: var(--tm-ink-muted);
    font-size: 15px;
    line-height: 1.4;
    overflow: hidden;
    text-overflow: ellipsis;
    ${(p) =>
        p.$compact
            ? 'white-space: nowrap;'
            : 'display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;'}
`

const Message = styled.p`
    margin: 0;
    color: var(--tm-ink-muted);
    font: var(--tm-type-body);
    font-size: 16px;
`

type LibraryBrowserProps = {
    /** One-line rows for the narrow panel. */
    compact?: boolean
    /** The key code of the entry being viewed, such as "N12", to highlight it. */
    selectedCode?: string
}

export const LibraryBrowser = ({ compact = false, selectedCode }: LibraryBrowserProps) => {
    const { user, loading: authLoading, signInWithGoogle } = useAuth()
    const { entries, loading, error } = useLibrary()
    const [query, setQuery] = useState('')
    const [category, setCategory] = useState<KeyCategory | null>(null)
    const resultsId = useId()

    const counts = useMemo(() => {
        const result = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<KeyCategory, number>
        for (const entry of entries) result[entry.category as KeyCategory]++
        return result
    }, [entries])

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase()
        return entries.filter((entry) => {
            if (category && entry.category !== category) return false
            if (!q) return true
            const code = keyCode({ category: entry.category as KeyCategory, number: entry.number }).toLowerCase()
            return (
                code === q ||
                code.startsWith(q) ||
                entry.name.toLowerCase().includes(q) ||
                (entry.description ?? '').toLowerCase().includes(q) ||
                entry.tags.some((tag) => tag.toLowerCase().includes(q))
            )
        })
    }, [entries, query, category])

    if (authLoading) return null

    if (!user) {
        return (
            <Wrapper>
                <Message>Sign in to keep a library. Everything you save from the tools gets a key and shows up here.</Message>
                <div>
                    <Button variant="ghost" onClick={() => signInWithGoogle(window.location.href)}>
                        Sign in with Google
                    </Button>
                </div>
            </Wrapper>
        )
    }

    if (error) return <Notice tone="error">{error}</Notice>

    if (loading) return <Message role="status">Loading the library…</Message>

    if (entries.length === 0) {
        return <Message>Your library is empty. Names, maps, shops and soundscapes you save from the tools show up here.</Message>
    }

    return (
        <Wrapper>
            <SearchField>
                <span className="ds-sr-only">Search the library</span>
                <Search size={18} aria-hidden />
                <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search names, tags or N12"
                    aria-controls={resultsId}
                />
            </SearchField>

            <Chips role="group" aria-label="Show category">
                <Chip type="button" aria-pressed={category === null} onClick={() => setCategory(null)}>
                    All <span className="count">{entries.length}</span>
                </Chip>
                {CATEGORIES.filter((c) => counts[c] > 0).map((c) => (
                    <Chip
                        key={c}
                        type="button"
                        aria-pressed={category === c}
                        onClick={() => setCategory(category === c ? null : c)}
                    >
                        {KEY_CATEGORIES[c].plural} <span className="count">{counts[c]}</span>
                    </Chip>
                ))}
            </Chips>

            {/* Read out the count, not the whole list, as the filter changes */}
            <span className="ds-sr-only" role="status">
                {shown.length} {shown.length === 1 ? 'entry' : 'entries'} shown
            </span>

            <div id={resultsId}>
                {shown.length === 0 ? (
                    <Message>Nothing matches. Try another word, or show all categories.</Message>
                ) : (
                    <List aria-label="Library entries">
                        {shown.map((row) => {
                            const entry = toKeyedEntry(row)
                            const code = keyCode(entry)
                            return (
                                <Row key={row.id} $selected={code === selectedCode}>
                                    <span>
                                        <KeyedLink entry={entry} dense />
                                    </span>
                                    {row.description && (
                                        <Description $compact={compact}>{row.description}</Description>
                                    )}
                                </Row>
                            )
                        })}
                    </List>
                )}
            </div>
        </Wrapper>
    )
}
