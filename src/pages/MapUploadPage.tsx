import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'
import { Textfield } from '@digdir/designsystemet-react'
import { ImageUp } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { nextKeyNumber } from '../services/library'
import { ACCEPTED_TYPES, MAP_LEVELS, MapLevel, PreparedMap, prepareMapImage, uploadMap } from '../services/maps'
import { keyCode } from '../components/keys/keys'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { Panel } from '../components/Panel'
import { SavesAs } from '../components/ToolPanel'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'

/*
 * Upload a picture as a map: world, city, building or dungeon. It becomes an
 * M entry in the current campaign's library and opens in the map viewer.
 */

const Form = styled.form`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
    max-width: 720px;
`

const Drop = styled.label<{ $over: boolean }>`
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--tm-space-sm);
    min-height: 220px;
    padding: var(--tm-space-xl);
    border: 1px dashed ${(p) => (p.$over ? 'var(--tm-ink)' : 'var(--tm-hairline-strong)')};
    border-radius: var(--tm-radius-panel);
    background: ${(p) => (p.$over ? 'var(--tm-surface-hover)' : 'var(--tm-ground)')};
    color: var(--tm-ink-muted);
    font: var(--tm-type-ui);
    text-align: center;
    cursor: pointer;
    overflow: hidden;

    input {
        position: absolute;
        width: 1px;
        height: 1px;
        opacity: 0;
    }

    &:focus-within {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }

    img {
        display: block;
        max-width: 100%;
        max-height: 360px;
        border-radius: var(--tm-radius-control);
    }

    strong {
        color: var(--tm-ink);
        font-weight: 600;
    }
`

const Hint = styled.span`
    font-size: 15px;
    font-weight: 400;
`

const Levels = styled.fieldset`
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;

    legend {
        padding: 0;
        margin-bottom: var(--tm-space-sm);
        font: var(--tm-type-ui);
        font-weight: 600;
        color: var(--tm-ink);
    }
`

const LevelGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--tm-space-sm);

    @media (max-width: 767px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    label {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 10px 12px;
        min-height: 44px;
        box-sizing: border-box;
        border: 1px solid var(--tm-hairline);
        border-radius: var(--tm-radius-control);
        background: var(--tm-surface);
        cursor: pointer;
        font: var(--tm-type-ui);
        color: var(--tm-ink);

        &:hover {
            background: var(--tm-surface-hover);
        }

        &:has(input:checked) {
            border-color: var(--tm-ink);
            box-shadow: inset 0 0 0 1px var(--tm-ink);
        }

        &:has(input:focus-visible) {
            outline: 2px solid var(--tm-ink);
            outline-offset: 2px;
        }

        input {
            position: absolute;
            opacity: 0;
            pointer-events: none;
        }

        span {
            font-size: 14px;
            font-weight: 400;
            color: var(--tm-ink-muted);
        }
    }
`

const Footer = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-md);
    padding-top: var(--tm-space-lg);
    border-top: 1px solid var(--tm-hairline);
`

const nameFromFile = (file: File) =>
    file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^./, (c) => c.toUpperCase())

export const MapUploadPage = () => {
    const navigate = useNavigate()
    const { user, loading: authLoading, signInWithGoogle } = useAuth()
    const { campaign, ensureCampaign } = useCampaign()
    const library = useLibrary()

    const [file, setFile] = useState<File | null>(null)
    const [preview, setPreview] = useState<string | null>(null)
    const [prepared, setPrepared] = useState<PreparedMap | null>(null)
    const [preparing, setPreparing] = useState(false)
    const [name, setName] = useState('')
    const [level, setLevel] = useState<MapLevel>('world')
    const [over, setOver] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [nextNumber, setNextNumber] = useState<number | null>(null)
    const nameTouched = useRef(false)

    useEffect(() => {
        if (!campaign) return setNextNumber(1)
        nextKeyNumber(campaign.id, 'M').then(setNextNumber, () => setNextNumber(null))
    }, [campaign, library.entries.length])

    useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

    const choose = async (picked: File | undefined) => {
        if (!picked) return
        setError(null)
        setPrepared(null)
        setFile(picked)
        setPreview(URL.createObjectURL(picked))
        if (!nameTouched.current) setName(nameFromFile(picked))
        setPreparing(true)
        try {
            setPrepared(await prepareMapImage(picked))
        } catch (err) {
            setError((err as Error).message)
            setFile(null)
            setPreview(null)
        } finally {
            setPreparing(false)
        }
    }

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!prepared) return setError('Choose a picture first.')
        if (!name.trim()) return setError('Give the map a name.')
        setBusy(true)
        setError(null)
        try {
            const target = await ensureCampaign()
            const row = await uploadMap({ campaignId: target.id, name: name.trim(), level, prepared, add: library.add })
            navigate(`/map/view/${keyCode({ category: 'M', number: row.number })}`)
        } catch (err) {
            setError((err as Error).message)
            setBusy(false)
        }
    }

    const back = { to: '/map', label: 'Maps' }

    if (authLoading) {
        return (
            <WorkArea>
                <StatusMessage role="status">Loading…</StatusMessage>
            </WorkArea>
        )
    }

    if (!user) {
        return (
            <WorkArea>
                <PageHeader title="Upload a map" back={back} />
                <Notice tone="warning">
                    <span>
                        Sign in to upload maps. They are saved to your campaign, and only you can see them.{' '}
                        <button type="button" onClick={() => signInWithGoogle()}>
                            Sign in
                        </button>
                    </span>
                </Notice>
            </WorkArea>
        )
    }

    const code = nextNumber ? keyCode({ category: 'M', number: nextNumber }) : null

    return (
        <WorkArea>
            <PageHeader
                title="Upload a map"
                back={back}
                description="A world, city, building or dungeon map from a picture. It's saved to your library with an M key, and only you can see it."
            />
            <Panel>
                <Form onSubmit={submit} noValidate>
                    <Drop
                        $over={over}
                        onDragOver={(e) => {
                            e.preventDefault()
                            setOver(true)
                        }}
                        onDragLeave={() => setOver(false)}
                        onDrop={(e) => {
                            e.preventDefault()
                            setOver(false)
                            choose(e.dataTransfer.files[0])
                        }}
                    >
                        <input
                            type="file"
                            accept={ACCEPTED_TYPES.join(',')}
                            onChange={(e) => choose(e.target.files?.[0])}
                            disabled={busy}
                        />
                        {preview ? (
                            <>
                                <img src={preview} alt="" />
                                <Hint className="tm-numerals" aria-live="polite">
                                    {preparing
                                        ? 'Preparing…'
                                        : prepared
                                        ? `${file?.name} · ${prepared.width} × ${prepared.height} px${
                                              prepared.scaled ? ' (scaled down to fit)' : ''
                                          } · choose another`
                                        : ''}
                                </Hint>
                            </>
                        ) : (
                            <>
                                <ImageUp size={28} aria-hidden />
                                <strong>Drop a picture here or choose a file</strong>
                                <Hint>PNG, JPEG or WebP, up to 50 MB</Hint>
                            </>
                        )}
                    </Drop>

                    <Levels>
                        <legend>What it shows</legend>
                        <LevelGrid>
                            {MAP_LEVELS.map((l) => (
                                <label key={l.value}>
                                    <input
                                        type="radio"
                                        name="level"
                                        value={l.value}
                                        checked={level === l.value}
                                        onChange={() => setLevel(l.value)}
                                    />
                                    {l.label}
                                    <span>{l.hint}</span>
                                </label>
                            ))}
                        </LevelGrid>
                    </Levels>

                    <Textfield
                        label="Name"
                        value={name}
                        onChange={(e) => {
                            nameTouched.current = true
                            setName(e.target.value)
                        }}
                        required
                    />

                    {error && <Notice tone="error">{error}</Notice>}

                    <Footer>
                        <SavesAs code={code} name={name} empty="Name the map to save it." />
                        <div>
                            <Button type="submit" disabled={busy || preparing || !prepared || !name.trim()}>
                                {busy ? 'Uploading…' : 'Upload map'}
                            </Button>
                        </div>
                    </Footer>
                </Form>
            </Panel>
        </WorkArea>
    )
}
