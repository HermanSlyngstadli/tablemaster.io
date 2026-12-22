import { useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'
import { Search } from 'lucide-react'
import { useLibrary } from '../../contexts/LibraryContext'
import { matchesQuery } from '../../services/library'
import { KeyBadge } from '../keys/KeyBadge'
import { KEY_CATEGORIES, keyCode, type KeyCategory } from '../keys/keys'

/*
 * The header's library search (DESIGN.md: desktop only; tablets search in the
 * library panel, phones get an icon that opens the library page). A combobox:
 * type a name, tag or key, pick with arrows and Enter. "N12" then Enter jumps
 * straight to that entry.
 */

const MAX_RESULTS = 8

const Wrapper = styled.div`
    position: relative;
    width: min(360px, 32vw);

    @media (max-width: 1279px) {
        display: none;
    }
`

const Field = styled.label`
    display: flex;
    align-items: center;
    gap: var(--tm-space-sm);
    height: 36px;
    padding: 0 var(--tm-space-md);
    border-radius: var(--tm-radius-control);
    background: var(--tm-plum-raised);
    color: var(--tm-on-plum-muted);
    border: 1px solid transparent;

    &:focus-within {
        border-color: var(--tm-on-plum-muted);
    }

    & input {
        flex: 1;
        min-width: 0;
        height: 100%;
        border: none;
        background: transparent;
        color: var(--tm-on-plum);
        font: var(--tm-type-ui);
        font-size: 15px;
        outline: none;
    }
    & input::placeholder {
        color: var(--tm-on-plum-muted);
        opacity: 1;
    }
`

const List = styled.ul`
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    z-index: 70;
    margin: 0;
    padding: var(--tm-space-xs);
    list-style: none;
    background: var(--tm-surface);
    color: var(--tm-ink);
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-panel);
    box-shadow: var(--tm-shadow-popover);
`

const Option = styled.li`
    display: flex;
    align-items: center;
    gap: var(--tm-space-sm);
    min-height: 40px;
    padding: 0 var(--tm-space-sm);
    border-radius: var(--tm-radius-control);
    cursor: pointer;
    font: var(--tm-type-ui);

    &[aria-selected='true'] {
        background: var(--tm-selected-wash);
        box-shadow: inset 2px 0 0 var(--tm-key);
    }
`

const Code = styled.span`
    font-weight: 700;
    color: var(--tm-key);
    font-variant-numeric: lining-nums tabular-nums;
`

const Name = styled.span`
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
`

const Note = styled.span`
    color: var(--tm-ink-muted);
`

type Result = { id: string; label: string; to: string; category?: KeyCategory; code?: string }

export const HeaderSearch = () => {
    const { entries } = useLibrary()
    const navigate = useNavigate()
    const [query, setQuery] = useState('')
    const [open, setOpen] = useState(false)
    const [active, setActive] = useState(0)
    const input = useRef<HTMLInputElement>(null)
    const listId = useId()
    const optionId = (i: number) => `${listId}-option-${i}`

    const results = useMemo<Result[]>(() => {
        const q = query.trim()
        if (!q) return []
        const matches = entries.filter((e) => matchesQuery(e, q))
        // An exact key ("n2") comes first.
        const exact = (e: typeof entries[number]) =>
            keyCode({ category: e.category as KeyCategory, number: e.number }).toLowerCase() === q.toLowerCase()
        matches.sort((a, b) => Number(exact(b)) - Number(exact(a)))
        const found: Result[] = matches.slice(0, MAX_RESULTS).map((e) => {
            const code = keyCode({ category: e.category as KeyCategory, number: e.number })
            return {
                id: e.id,
                label: `${KEY_CATEGORIES[e.category as KeyCategory].singular} ${e.number}, ${e.name}`,
                to: `/library/${code}`,
                category: e.category as KeyCategory,
                code,
            }
        })
        const all = { id: 'all', label: `Search the library for “${q}”`, to: `/library?q=${encodeURIComponent(q)}` }
        return [...found, all]
    }, [entries, query])

    const expanded = open && results.length > 0
    const current = Math.min(active, results.length - 1)

    const choose = (result: Result) => {
        setOpen(false)
        setQuery('')
        input.current?.blur()
        navigate(result.to)
    }

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown' && results.length) {
            e.preventDefault()
            setOpen(true)
            setActive((i) => (i + 1) % results.length)
        } else if (e.key === 'ArrowUp' && results.length) {
            e.preventDefault()
            setOpen(true)
            setActive((i) => (i - 1 + results.length) % results.length)
        } else if (e.key === 'Enter' && expanded) {
            e.preventDefault()
            choose(results[current])
        } else if (e.key === 'Escape') {
            if (expanded) setOpen(false)
            else setQuery('')
        }
    }

    return (
        <Wrapper>
            <Field>
                <Search size={18} aria-hidden />
                <span className="ds-sr-only">Search the library</span>
                <input
                    ref={input}
                    type="search"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={expanded}
                    aria-controls={listId}
                    aria-activedescendant={expanded ? optionId(current) : undefined}
                    placeholder="Search the library or type N12"
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value)
                        setActive(0)
                        setOpen(true)
                    }}
                    onFocus={() => setOpen(true)}
                    onBlur={() => setOpen(false)}
                    onKeyDown={onKeyDown}
                />
            </Field>
            <List id={listId} role="listbox" aria-label="Library matches" hidden={!expanded}>
                {results.map((r, i) => (
                    <Option
                        key={r.id}
                        id={optionId(i)}
                        role="option"
                        aria-selected={i === current}
                        aria-label={r.label}
                        // Keep focus in the field, so blur doesn't close the list first.
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActive(i)}
                        onClick={() => choose(r)}
                    >
                        {r.category && r.code ? (
                            <>
                                <KeyBadge category={r.category} />
                                <Code>{r.code}</Code>
                                <Name>{r.label.slice(r.label.indexOf(', ') + 2)}</Name>
                            </>
                        ) : (
                            <Note>{r.label}</Note>
                        )}
                    </Option>
                ))}
            </List>
        </Wrapper>
    )
}
