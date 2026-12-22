import { useId, useMemo, useState } from 'react'
import styled from 'styled-components'
import { Search } from 'lucide-react'
import { LibraryRow } from '../../services/library'
import { KeyBadge } from '../keys/KeyBadge'
import { KeyCategory, keyCode } from '../keys/keys'

/*
 * Choosing library entries inside a tool panel: a search box over a list of
 * radio buttons (one entry) or checkboxes (several).
 */

const SearchBox = styled.label`
    display: flex;
    align-items: center;
    gap: var(--tm-space-sm);
    height: 44px;
    padding: 0 var(--tm-space-md);
    margin-bottom: var(--tm-space-md);
    border: 1px solid var(--tm-hairline-strong);
    border-radius: var(--tm-radius-control);
    color: var(--tm-ink-muted);

    &:focus-within {
        outline: 2px solid var(--tm-ink);
        outline-offset: 1px;
    }

    input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        color: var(--tm-ink);
        font: var(--tm-type-ui);
        font-weight: 400;
    }
`

const List = styled.fieldset`
    margin: 0;
    padding: 0;
    border: none;
    min-width: 0;

    legend {
        padding: 0;
        margin-bottom: var(--tm-space-sm);
        font: var(--tm-type-ui);
        font-weight: 600;
    }
`

const Row = styled.label`
    display: flex;
    align-items: center;
    gap: var(--tm-space-md);
    min-height: 48px;
    padding: var(--tm-space-xs) var(--tm-space-sm);
    border-top: 1px solid var(--tm-hairline);
    cursor: pointer;

    &:hover {
        background: var(--tm-surface-hover);
    }

    &:has(input:checked) {
        background: var(--tm-selected-wash);
        box-shadow: inset 2px 0 0 var(--tm-key);
    }

    input {
        flex-shrink: 0;
        width: 18px;
        height: 18px;
        margin: 0;
        accent-color: var(--tm-plum);
    }
`

const Text = styled.span`
    display: flex;
    flex-direction: column;
    min-width: 0;

    b {
        font: var(--tm-type-key);
        font-variant-numeric: var(--tm-numerals);
        color: var(--tm-key);
    }

    span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: 500;
    }

    small {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 14px;
        color: var(--tm-ink-muted);
    }
`

const Empty = styled.p`
    margin: 0;
    color: var(--tm-ink-muted);
`

type EntryPickerProps = {
    legend: string
    entries: LibraryRow[]
    multiple?: boolean
    selected: string[]
    onChange: (ids: string[]) => void
    /** Shown when the library has nothing to pick. */
    empty: React.ReactNode
}

const matches = (row: LibraryRow, query: string) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (
        row.name.toLowerCase().includes(q) ||
        keyCode({ category: row.category as KeyCategory, number: row.number }).toLowerCase() === q ||
        row.tags.some((t) => t.toLowerCase().includes(q))
    )
}

export const EntryPicker = ({ legend, entries, multiple = false, selected, onChange, empty }: EntryPickerProps) => {
    const id = useId()
    const [query, setQuery] = useState('')
    const shown = useMemo(() => entries.filter((e) => matches(e, query)), [entries, query])

    if (entries.length === 0) return <Empty>{empty}</Empty>

    const toggle = (entryId: string, checked: boolean) => {
        if (!multiple) onChange([entryId])
        else onChange(checked ? [...selected, entryId] : selected.filter((s) => s !== entryId))
    }

    return (
        <>
            <SearchBox>
                <Search size={18} aria-hidden />
                <input
                    type="search"
                    aria-label="Search the library"
                    placeholder="Search names, tags or N12"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
            </SearchBox>
            <List>
                <legend>{legend}</legend>
                {shown.length === 0 && <Empty>Nothing matches “{query}”.</Empty>}
                {shown.map((row) => {
                    const category = row.category as KeyCategory
                    return (
                        <Row key={row.id}>
                            <input
                                type={multiple ? 'checkbox' : 'radio'}
                                name={`${id}-entry`}
                                checked={selected.includes(row.id)}
                                onChange={(e) => toggle(row.id, e.target.checked)}
                            />
                            <KeyBadge category={category} />
                            <Text>
                                <span>
                                    <b>{keyCode({ category, number: row.number })}</b> {row.name}
                                </span>
                                {row.description && <small>{row.description}</small>}
                            </Text>
                        </Row>
                    )
                })}
            </List>
        </>
    )
}
