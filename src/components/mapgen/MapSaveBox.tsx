import React, { useState } from 'react'
import styled from 'styled-components'
import { useAuth } from '../../contexts/AuthContext'
import { LibraryRow, toKeyedEntry } from '../../services/library'
import { KeyedLink } from '../keys/KeyedLink'
import { keyCode } from '../keys/keys'
import { Button } from '../Button'

/*
 * Saving the current map to the library. Signed out it only says that
 * signing in allows saving. Signed in it asks for a name the first time; once
 * the map is a library entry it shows the entry's keyed link, and after a
 * change offers to update that entry or save a new one.
 */

const Box = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
`

const Row = styled.form`
    display: flex;
    gap: var(--tm-space-sm);

    input {
        flex: 1;
        min-width: 0;
        height: 40px;
        box-sizing: border-box;
        padding: 0 10px;
        border: 1px solid var(--tm-hairline-strong);
        border-radius: var(--tm-radius-control);
        background: var(--tm-surface);
        color: var(--tm-ink);
        font: var(--tm-type-ui);
        font-weight: 400;

        &:focus-visible {
            outline: 2px solid var(--tm-ink);
            outline-offset: 1px;
        }

        @media (max-width: 1279px) {
            height: 44px;
        }
    }
`

const Line = styled.p`
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--tm-space-xs);
    color: var(--tm-ink-muted);
    font-size: 15px;
    line-height: 1.4;
`

const Error = styled.p`
    margin: 0;
    color: var(--ds-color-danger-text-default);
    font-size: 15px;
`

type Props = {
    /** The library entry this map was saved as or opened from, if any. */
    entry: LibraryRow | null
    /** Whether the map differs from that entry. */
    changed: boolean
    onSaveNew: (name: string) => Promise<void>
    onUpdate: () => Promise<void>
}

export const MapSaveBox = ({ entry, changed, onSaveNew, onUpdate }: Props) => {
    const { user, signInWithGoogle } = useAuth()
    const [name, setName] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [savingAsNew, setSavingAsNew] = useState(false)

    if (!user) {
        return (
            <Line>
                <span>
                    <Button
                        variant="ghost"
                        onClick={() => signInWithGoogle(window.location.href)}
                        style={{ height: 32, padding: '0 10px' }}
                    >
                        Sign in
                    </Button>{' '}
                    to save maps to your library.
                </span>
            </Line>
        )
    }

    const run = async (work: () => Promise<void>) => {
        setBusy(true)
        setError(null)
        try {
            await work()
            setName('')
            setSavingAsNew(false)
        } catch (err) {
            setError((err as Error).message)
        } finally {
            setBusy(false)
        }
    }

    const nameForm = (
        <Row
            onSubmit={(e) => {
                e.preventDefault()
                const trimmed = name.trim()
                if (!trimmed) {
                    setError('Give the map a name.')
                    return
                }
                run(() => onSaveNew(trimmed))
            }}
        >
            <label htmlFor="map-name" className="ds-sr-only">
                Map name
            </label>
            <input
                id="map-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name this map"
                autoComplete="off"
            />
            <Button type="submit" variant="ghost" disabled={busy}>
                {busy ? 'Saving…' : 'Save'}
            </Button>
        </Row>
    )

    if (!entry || savingAsNew) {
        return (
            <Box>
                {nameForm}
                {savingAsNew && (
                    <Button variant="ghost" onClick={() => setSavingAsNew(false)} style={{ alignSelf: 'flex-start' }}>
                        Cancel
                    </Button>
                )}
                {error && <Error role="alert">{error}</Error>}
            </Box>
        )
    }

    const keyed = toKeyedEntry(entry)
    return (
        <Box>
            <Line>
                {changed ? 'Changed since saving as' : 'Saved as'} <KeyedLink entry={keyed} dense />
            </Line>
            {changed && (
                <Line>
                    <Button variant="ghost" onClick={() => run(onUpdate)} disabled={busy}>
                        {busy ? 'Saving…' : `Update ${keyCode(keyed)}`}
                    </Button>
                    <Button variant="ghost" onClick={() => setSavingAsNew(true)} disabled={busy}>
                        Save as new map
                    </Button>
                </Line>
            )}
            {error && <Error role="alert">{error}</Error>}
        </Box>
    )
}
