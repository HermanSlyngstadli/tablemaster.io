import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import styled from 'styled-components'
import { Field, Label, Textarea, Textfield } from '@digdir/designsystemet-react'
import { Pencil, Trash2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLibrary } from '../contexts/LibraryContext'
import { openLinkFor } from '../services/library'
import { getShopIdForEntry } from '../services/shops'
import { listUsage } from '../services/sessions'
import { KEY_CATEGORIES, KeyCategory, keyCode } from '../components/keys/keys'
import { KeyBadge } from '../components/keys/KeyBadge'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel, PanelHeader } from '../components/Panel'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'

const KeyLine = styled.span`
    display: inline-flex;
    align-items: center;
    gap: var(--tm-space-sm);
`

const UsedIn = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xs);

    ul {
        display: flex;
        flex-wrap: wrap;
        gap: var(--tm-space-xs) var(--tm-space-lg);
        margin: 0;
        padding: 0;
        list-style: none;
    }
`

const Description = styled.p`
    margin: 0;
    max-width: 68ch;
    font: var(--tm-type-body);
    white-space: pre-line;
`

const Tags = styled.ul`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-xs);
    margin: 0;
    padding: 0;
    list-style: none;

    li {
        padding: 2px var(--tm-space-sm);
        border: 1px solid var(--tm-hairline);
        border-radius: var(--tm-radius-key);
        color: var(--tm-ink-muted);
        font: var(--tm-type-ui);
        font-size: 15px;
    }
`

const Stack = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
`

const Meta = styled.p`
    margin: 0;
    color: var(--tm-ink-muted);
    font-size: 15px;
`

const Form = styled.form`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
    max-width: 640px;
`

const Actions = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-sm);
`

const ConfirmBox = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
`

const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

const parseTags = (text: string) =>
    Array.from(
        new Set(
            text
                .split(',')
                .map((tag) => tag.trim())
                .filter(Boolean)
        )
    )

export const LibraryEntryPage = () => {
    const { code = '' } = useParams<{ code: string }>()
    const navigate = useNavigate()
    const { user, loading: authLoading } = useAuth()
    const { findByCode, entries, loading, update, remove } = useLibrary()
    const row = findByCode(code)

    const [editing, setEditing] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [form, setForm] = useState({ name: '', description: '', tags: '' })

    // An S entry opens its own shop, not the Shops page.
    const rowId = row?.id
    const isShop = row?.category === 'S'
    const [shopId, setShopId] = useState<string | null>(null)
    useEffect(() => {
        setShopId(null)
        if (!rowId || !isShop) return
        let cancelled = false
        getShopIdForEntry(rowId)
            .then((id) => !cancelled && setShopId(id))
            .catch(() => undefined)
        return () => {
            cancelled = true
        }
    }, [rowId, isShop])

    // Where it's used: "Session 4, scene 2".
    const [usage, setUsage] = useState<{ label: string; to: string }[] | null>(null)
    useEffect(() => {
        setUsage(null)
        if (!rowId) return
        let cancelled = false
        listUsage(rowId)
            .then((list) => !cancelled && setUsage(list))
            .catch(() => !cancelled && setUsage([]))
        return () => {
            cancelled = true
        }
    }, [rowId])

    // Leave edit and delete when moving to another entry.
    useEffect(() => {
        setEditing(false)
        setConfirmDelete(false)
        setError(null)
    }, [code])

    const back = { to: '/library', label: 'Library' }

    if (authLoading || loading) {
        return (
            <WorkArea>
                <StatusMessage role="status">Loading…</StatusMessage>
            </WorkArea>
        )
    }

    if (!user || !row) {
        return (
            <WorkArea>
                <PageHeader title={code.toUpperCase()} back={back} />
                <Notice tone="error">
                    {user
                        ? `There's no ${code.toUpperCase()} in this campaign. It may have been deleted; its key isn't given to anything else.`
                        : 'Sign in to see your library.'}
                </Notice>
            </WorkArea>
        )
    }

    const category = row.category as KeyCategory
    const keyText = keyCode({ category, number: row.number })
    // A place named on a map opens that map.
    const placeMap = (row.data as { map?: { entry?: string | null } } | null)?.map?.entry
    const mapRow = placeMap ? entries.find((e) => e.id === placeMap) : undefined
    const tool = shopId
        ? { to: `/shop/${shopId}/manage`, label: 'shop' }
        : mapRow
        ? { to: `/map/fantasy?open=${keyCode({ category: 'M', number: mapRow.number })}`, label: 'map' }
        : openLinkFor(row)

    const startEditing = () => {
        setForm({ name: row.name, description: row.description ?? '', tags: row.tags.join(', ') })
        setConfirmDelete(false)
        setEditing(true)
    }

    const save = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!form.name.trim()) {
            setError('Give it a name.')
            return
        }
        setBusy(true)
        setError(null)
        try {
            await update(row.id, {
                name: form.name.trim(),
                description: form.description.trim() || null,
                tags: parseTags(form.tags),
            })
            setEditing(false)
        } catch (err) {
            setError((err as Error).message)
        } finally {
            setBusy(false)
        }
    }

    const doDelete = async () => {
        setBusy(true)
        setError(null)
        try {
            await remove(row.id)
            navigate('/library')
        } catch (err) {
            setError((err as Error).message)
            setBusy(false)
        }
    }

    return (
        <WorkArea>
            <PageHeader
                eyebrow={
                    <KeyLine className="tm-label tm-numerals">
                        <span aria-hidden>
                            <KeyBadge category={category} />
                        </span>
                        {KEY_CATEGORIES[category].singular} {row.number} · {keyText}
                    </KeyLine>
                }
                title={row.name}
                back={back}
                actions={
                    !editing && (
                        <>
                            <ButtonLink to={tool.to}>Open {tool.label}</ButtonLink>
                            <Button variant="ghost" onClick={startEditing}>
                                <Pencil size={16} aria-hidden />
                                Edit
                            </Button>
                            <Button
                                variant="danger"
                                onClick={() => setConfirmDelete(true)}
                                aria-expanded={confirmDelete}
                            >
                                <Trash2 size={16} aria-hidden />
                                Delete
                            </Button>
                        </>
                    )
                }
            />

            {error && <Notice tone="error">{error}</Notice>}

            {confirmDelete && (
                <Notice tone="warning">
                    <ConfirmBox>
                        <span>
                            {`Delete ${keyText} ${row.name} for good? This can’t be undone, and the key ${keyText} won’t be given to anything else.`}
                            {category === 'S' && ' The shop and all its items are deleted with it.'}
                        </span>
                        <Actions>
                            <Button variant="danger" onClick={doDelete} disabled={busy}>
                                Delete {keyText}
                            </Button>
                            <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={busy}>
                                Keep it
                            </Button>
                        </Actions>
                    </ConfirmBox>
                </Notice>
            )}

            {editing ? (
                <Panel aria-labelledby="edit-heading">
                    <PanelHeader title={`Edit ${keyText}`} id="edit-heading" />
                    <Form onSubmit={save}>
                        <Textfield
                            label="Name"
                            value={form.name}
                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                            required
                        />
                        <Field>
                            <Label htmlFor="entry-description">Description</Label>
                            <Textarea
                                id="entry-description"
                                rows={4}
                                value={form.description}
                                onChange={(e) => setForm({ ...form, description: e.target.value })}
                            />
                        </Field>
                        <Textfield
                            label="Tags"
                            description="Separate tags with commas."
                            value={form.tags}
                            onChange={(e) => setForm({ ...form, tags: e.target.value })}
                        />
                        <Actions>
                            <Button type="submit" disabled={busy}>
                                {busy ? 'Saving…' : 'Save changes'}
                            </Button>
                            <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
                                Cancel
                            </Button>
                        </Actions>
                    </Form>
                </Panel>
            ) : (
                <Panel aria-labelledby="details-heading">
                    <PanelHeader title="Details" id="details-heading" />
                    <Stack>
                        {row.description ? (
                            <Description>{row.description}</Description>
                        ) : (
                            <Meta>No description yet.</Meta>
                        )}
                        {row.tags.length > 0 && (
                            <Tags aria-label="Tags">
                                {row.tags.map((tag) => (
                                    <li key={tag}>{tag}</li>
                                ))}
                            </Tags>
                        )}
                        {usage && usage.length > 0 && (
                            <UsedIn className="tm-numerals">
                                <span className="tm-label">Used in</span>
                                <ul>
                                    {usage.map((u) => (
                                        <li key={u.to}>
                                            <Link to={u.to}>{u.label}</Link>
                                        </li>
                                    ))}
                                </ul>
                            </UsedIn>
                        )}
                        <Meta className="tm-numerals">
                            Saved <time dateTime={row.created_at}>{formatDate(row.created_at)}</time>
                            {row.updated_at.slice(0, 10) !== row.created_at.slice(0, 10) && (
                                <>
                                    {' '}
                                    · changed <time dateTime={row.updated_at}>{formatDate(row.updated_at)}</time>
                                </>
                            )}
                        </Meta>
                    </Stack>
                </Panel>
            )}
        </WorkArea>
    )
}
