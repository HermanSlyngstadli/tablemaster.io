import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import styled, { css } from 'styled-components'
import { ArrowLeft, ChevronLeft, ChevronRight, Pause, Play, Volume2 } from 'lucide-react'
import { KeyedLink } from '../components/keys/KeyedLink'
import { useAuth } from '../contexts/AuthContext'
import { useCampaign } from '../contexts/CampaignContext'
import { useLibrary } from '../contexts/LibraryContext'
import { LibraryRow, toKeyedEntry } from '../services/library'
import { pickNextSession } from '../components/sessions/prep'
import { getSession, listSessions, sceneTitle, sessionTitle, type Session } from '../services/sessions'
import { DEFAULT_SETTINGS, EFFECTS, normalizeSettings } from '../soundscape/definitions'
import { isTyping, useSoundscape } from '../soundscape/useSoundscape'
import { SWITCH_FADE } from '../soundscape/engine'

/*
 * Run mode (DESIGN.md): the session at the table. Night ground, one scene at a
 * time with previous and next, sound controls at 56px and effects at 48px with
 * their shortcuts. Outside the app frame, so nothing competes with the scene.
 */

// --- Layout ------------------------------------------------------------------

const Night = styled.div`
    min-height: 100dvh;
    display: grid;
    grid-template-rows: auto 1fr;
    /* The effects grid's intrinsic width must not widen the page on phones. */
    grid-template-columns: minmax(0, 1fr);
    background: var(--tm-ground);
    color: var(--tm-ink);
    font: var(--tm-type-ui);
`

const TopBar = styled.header`
    display: flex;
    align-items: center;
    gap: var(--tm-space-lg);
    padding: var(--tm-space-sm) var(--tm-space-2xl);
    border-bottom: 1px solid var(--tm-hairline);
    background: var(--tm-surface);

    @media (max-width: 767px) {
        padding: var(--tm-space-sm) var(--tm-space-lg);
        gap: var(--tm-space-md);
    }
`

const target = css`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--tm-space-sm);
    min-height: 48px;
    min-width: 48px;
    padding: 0 var(--tm-space-lg);
    font: var(--tm-type-ui);
    color: var(--tm-ink);
    background: transparent;
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-control);
    text-decoration: none;
    cursor: pointer;

    &:hover:not(:disabled) {
        background: var(--tm-surface-hover);
        border-color: var(--tm-hairline-strong);
    }
    &:active:not(:disabled) {
        background: var(--tm-surface-active);
    }
    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
    &:disabled {
        color: var(--tm-ink-muted);
        border-color: var(--tm-surface-active);
        cursor: default;
    }
`

const Exit = styled(Link)`
    ${target}

    @media (max-width: 767px) {
        padding: 0;
        & > span {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip: rect(0 0 0 0);
            white-space: nowrap;
        }
    }
`

const SessionName = styled.p`
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--tm-ink-muted);
`

// Desktop: in the top bar. Phone: a bar along the bottom, where thumbs are.
const SceneNav = styled.nav`
    display: flex;
    align-items: center;
    gap: var(--tm-space-sm);

    @media (max-width: 767px) {
        position: fixed;
        inset: auto 0 0 0;
        box-sizing: border-box;
        z-index: 10;
        justify-content: space-between;
        padding: var(--tm-space-sm) var(--tm-space-lg) calc(var(--tm-space-sm) + env(safe-area-inset-bottom));
        background: var(--tm-surface);
        border-top: 1px solid var(--tm-hairline);
    }
`

const NavButton = styled.button`
    ${target}

    @media (max-width: 767px) {
        min-height: 56px;
        flex: 1;
    }
`

const Position = styled.span`
    padding: 0 var(--tm-space-sm);
    color: var(--tm-ink-muted);
    white-space: nowrap;
`

const Stage = styled.div`
    display: grid;
    grid-template-columns: minmax(0, 1fr) 380px;
    gap: var(--tm-space-2xl);
    align-items: start;
    box-sizing: border-box;
    width: 100%;
    max-width: 1240px;
    margin: 0 auto;
    padding: 48px var(--tm-space-2xl);

    @media (max-width: 1023px) {
        grid-template-columns: minmax(0, 1fr);
    }
    @media (max-width: 767px) {
        gap: var(--tm-space-xl);
        padding: var(--tm-space-xl) var(--tm-space-lg) 112px;
    }
`

const SceneMain = styled.main`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);
    min-width: 0;
`

const Eyebrow = styled.p`
    margin: 0 0 calc(-1 * var(--tm-space-md));
    color: var(--tm-ink-muted);
`

const Title = styled.h1`
    margin: 0;
    font: var(--tm-type-run-display);
    letter-spacing: var(--tm-type-run-display-tracking);
    overflow-wrap: anywhere;

    &:focus {
        outline: none;
    }
    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 4px;
    }

    @media (max-width: 767px) {
        font-size: 32px;
    }
`

const Notes = styled.p<{ $empty: boolean }>`
    margin: 0;
    max-width: 68ch;
    font: 400 22px / 1.55 var(--tm-font);
    white-space: pre-wrap;
    color: ${(p) => (p.$empty ? 'var(--tm-ink-muted)' : 'var(--tm-ink)')};

    @media (max-width: 767px) {
        font-size: 19px;
    }
`

const SectionLabel = styled.h2`
    margin: 0 0 var(--tm-space-sm);
    color: var(--tm-ink-muted);
`

const Chips = styled.ul`
    ${() => keyTarget}
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-sm);
    margin: 0;
    padding: 0;
    list-style: none;

`

// Keys big enough to hit at the table.
const keyTarget = css`
    & a {
        min-height: 44px;
        box-sizing: border-box;
        align-items: center;
    }
`

const AmbienceSlot = styled.div`
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--tm-space-sm);
    ${keyTarget}
`

const Switches = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: var(--tm-space-sm);
`
const SwitchButton = styled.button`
    ${target}
    &[aria-pressed='true'] {
        background: var(--tm-ink);
        border-color: var(--tm-ink);
        color: var(--tm-surface, #111);
    }
    &[aria-pressed='true']:hover {
        background: var(--tm-ink);
    }
`

const UpNext = styled.p`
    margin: 0;
    padding-top: var(--tm-space-lg);
    border-top: 1px solid var(--tm-hairline);
    color: var(--tm-ink-muted);
`

const Sound = styled.section`
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
    padding: var(--tm-space-xl);
    background: var(--tm-surface);
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-panel);

    @media (max-width: 767px) {
        padding: var(--tm-space-lg);
    }
`

const Muted = styled.p`
    margin: 0;
    color: var(--tm-ink-muted);
`

const Transport = styled.div`
    display: flex;
    align-items: center;
    gap: var(--tm-space-lg);
`

const PlayButton = styled.button`
    ${target}
    min-height: 56px;
    min-width: 132px;
    font-weight: 700;
    color: var(--tm-on-action);
    background: var(--tm-action);
    border-color: var(--tm-action);

    &:hover:not(:disabled) {
        background: var(--tm-action-hover);
        border-color: var(--tm-action-hover);
    }
    &:active:not(:disabled) {
        background: var(--tm-action-active);
    }
`

const PlayState = styled.span<{ $playing: boolean }>`
    display: inline-flex;
    align-items: center;
    gap: var(--tm-space-sm);
    color: ${(p) => (p.$playing ? 'var(--tm-playing)' : 'var(--tm-ink-muted)')};

    &::before {
        content: '';
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: currentColor;
        opacity: ${(p) => (p.$playing ? 1 : 0)};
    }
`

const VolumeRow = styled.label`
    display: flex;
    align-items: center;
    gap: var(--tm-space-md);
    min-height: 56px;
    color: var(--tm-ink-muted);

    & input {
        flex: 1;
        height: 56px;
        margin: 0;
        accent-color: var(--tm-ink);
        cursor: pointer;
    }
`

const Effects = styled.ul`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(140px, 100%), 1fr));
    gap: var(--tm-space-sm);
    margin: 0;
    padding: 0;
    list-style: none;
`

const EffectButton = styled.button`
    ${target}
    position: relative;
    overflow: hidden;
    width: 100%;
    justify-content: space-between;
    padding: 0 var(--tm-space-md);
    text-align: left;
`

const Kbd = styled.kbd`
    min-width: 1.6em;
    padding: 0 4px;
    font: inherit;
    font-size: 0.8rem;
    text-align: center;
    color: var(--tm-ink-muted);
    border: 1px solid var(--tm-hairline-strong);
    border-radius: 4px;
`

// Drains left to right over the effect's length.
const Progress = styled.span<{ $seconds: number }>`
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 3px;
    background: var(--tm-playing);
    transform-origin: left;
    animation: run-drain ${(p) => p.$seconds}s linear forwards;

    @keyframes run-drain {
        from {
            transform: scaleX(1);
        }
        to {
            transform: scaleX(0);
        }
    }
`

const Problem = styled.p`
    margin: 0;
    padding: var(--tm-space-md) var(--tm-space-lg);
    color: var(--tm-warning-ink);
    background: var(--tm-warning-wash);
    border-radius: var(--tm-radius-control);
`

const Message = styled.main`
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--tm-space-lg);
    max-width: 640px;
    padding: 48px var(--tm-space-2xl);

    & h1 {
        margin: 0;
        font: var(--tm-type-headline);
    }
`

// --- Helpers -----------------------------------------------------------------

const settingsOf = (row: LibraryRow | null) =>
    (row && normalizeSettings((row.data as { settings?: unknown } | null)?.settings)) || DEFAULT_SETTINGS

const loadingText = (loaded: number, total: number) =>
    total ? `Loading sounds ${loaded}/${total}…` : 'Loading sounds…'

// --- Page --------------------------------------------------------------------

export const RunPage = () => {
    const { number: numberParam = '' } = useParams()
    const number = Number(numberParam)
    const [searchParams, setSearchParams] = useSearchParams()
    const { user, loading: authLoading } = useAuth()
    const { campaign, loading: campaignLoading } = useCampaign()
    const library = useLibrary()

    const [session, setSession] = useState<Session | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const campaignId = campaign?.id ?? null

    const navigate = useNavigate()
    // /run (the header's Run button) runs the next session.
    const pickNext = numberParam === ''

    useEffect(() => {
        if (campaignLoading) return
        if (!campaignId || (!pickNext && !Number.isInteger(number))) {
            setSession(null)
            setLoading(false)
            return
        }
        let cancelled = false
        setLoading(true)
        const load = pickNext
            ? listSessions(campaignId).then((list) => pickNextSession(list)?.session ?? null)
            : getSession(campaignId, number)
        load.then((s) => {
            if (cancelled) return
            setSession(s)
            setError(null)
            if (pickNext && s) navigate(`/run/${s.number}`, { replace: true })
        })
            .catch((err: Error) => !cancelled && setError(err.message))
            .finally(() => !cancelled && setLoading(false))
        return () => {
            cancelled = true
        }
    }, [campaignId, number, pickNext, campaignLoading, navigate])

    // ?scene=2 keeps your place through a reload.
    const count = session?.scenes.length ?? 0
    const requested = Number(searchParams.get('scene') ?? '1')
    const index = count ? Math.min(Math.max(Number.isInteger(requested) ? requested - 1 : 0, 0), count - 1) : 0
    const scene = session?.scenes[index] ?? null

    const titleRef = useRef<HTMLHeadingElement>(null)
    const [announce, setAnnounce] = useState('')
    const go = useCallback(
        (to: number) => {
            if (!session || to < 0 || to >= session.scenes.length || to === index) return
            setSearchParams({ scene: String(to + 1) }, { replace: true })
            setAnnounce(`${sceneTitle(session.scenes[to], to)}, ${to + 1} of ${session.scenes.length}`)
            // The new scene's title, so reading starts at the top.
            requestAnimationFrame(() => titleRef.current?.focus())
        },
        [session, index, setSearchParams]
    )

    const byId = useMemo(() => new Map(library.entries.map((row) => [row.id, row])), [library.entries])
    const ambiences = (scene?.ambiences ?? []).flatMap((id) => {
        const row = byId.get(id)
        return row ? [row] : []
    })
    const firstId = ambiences[0]?.id ?? null
    const uses = (scene?.entries ?? []).flatMap((id) => {
        const row = byId.get(id)
        return row ? [row] : []
    })

    // The sound follows the scene: its first ambience plays, and the GM can
    // switch to its others. A scene with no ambience keeps the last one.
    const [sounding, setSounding] = useState<LibraryRow | null>(null)
    useEffect(() => {
        if (firstId) setSounding(byId.get(firstId) ?? null)
    }, [scene?.id, firstId, byId])
    const settings = useMemo(() => settingsOf(sounding), [sounding])

    // The scene's pick of effects; none saved means all of them.
    const effectKeys = scene?.effects?.join(',') ?? null
    const offered = useMemo(
        () => (effectKeys === null ? EFFECTS : EFFECTS.filter((fx) => effectKeys.split(',').includes(fx.key))),
        [effectKeys]
    )
    // Run mode has no sliders: every change is a switch, so it always fades.
    const sound = useSoundscape(settings, { effects: offered, fade: SWITCH_FADE })

    // Arrow keys step through scenes when you aren't typing.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
            if (e.key === 'ArrowRight' || e.key === 'PageDown') {
                e.preventDefault()
                go(index + 1)
            } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
                e.preventDefault()
                go(index - 1)
            }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [go, index])

    const prepLink = session ? `/sessions/${session.number}${scene ? `#scene-${index + 1}` : ''}` : '/sessions'
    const nextScene = session?.scenes[index + 1]

    const frame = (body: React.ReactNode) => (
        <Night data-color-scheme="dark">
            <TopBar>
                <Exit to={prepLink}>
                    <ArrowLeft size={20} aria-hidden />
                    <span>Back to prep</span>
                </Exit>
                <SessionName>{session ? sessionTitle(session) : 'Run mode'}</SessionName>
                {session && count > 0 && (
                    <SceneNav aria-label="Scenes">
                        <NavButton
                            type="button"
                            onClick={() => go(index - 1)}
                            disabled={index === 0}
                            aria-keyshortcuts="ArrowLeft"
                        >
                            <ChevronLeft size={22} aria-hidden />
                            Previous
                        </NavButton>
                        <Position className="tm-numerals" aria-hidden>
                            {index + 1} / {count}
                        </Position>
                        <NavButton
                            type="button"
                            onClick={() => go(index + 1)}
                            disabled={index >= count - 1}
                            aria-keyshortcuts="ArrowRight"
                        >
                            Next
                            <ChevronRight size={22} aria-hidden />
                        </NavButton>
                    </SceneNav>
                )}
            </TopBar>
            {body}
            <div role="status" className="ds-sr-only">
                {announce}
            </div>
        </Night>
    )

    if (authLoading || campaignLoading || (loading && !session)) {
        return frame(<Message role="status">Loading the session…</Message>)
    }

    if (!user) {
        return frame(
            <Message>
                <h1>Sign in to run a session</h1>
                <Muted>Sessions belong to a campaign, and campaigns need an account.</Muted>
                <Exit to="/sessions">Go to sessions</Exit>
            </Message>
        )
    }

    if (error) {
        return frame(
            <Message>
                <h1>The session didn&apos;t load</h1>
                <Problem>{error}</Problem>
            </Message>
        )
    }

    if (!session) {
        return frame(
            <Message>
                <h1>{pickNext ? 'No sessions to run yet' : 'Session not found'}</h1>
                <Muted>
                    {pickNext
                        ? `Plan a session in ${campaign?.name ?? 'your campaign'}, then run it here.`
                        : `There's no session ${numberParam} in ${campaign?.name ?? 'this campaign'}.`}
                </Muted>
                <Exit to="/sessions">Go to sessions</Exit>
            </Message>
        )
    }

    if (!scene) {
        return frame(
            <Message>
                <h1>{sessionTitle(session)} has no scenes yet</h1>
                <Muted>Run mode shows one scene at a time. Add scenes while you prepare.</Muted>
                <Exit to={`/sessions/${session.number}#add-scene`}>Add a scene</Exit>
            </Message>
        )
    }

    const status = sound.status
    const playError = status.kind === 'error' ? status.message : sound.loadError

    return frame(
        <Stage>
            <SceneMain>
                <Eyebrow className="tm-label tm-numerals">
                    Scene {index + 1} of {count}
                </Eyebrow>
                <Title ref={titleRef} tabIndex={-1}>
                    {scene.title.trim() || `Scene ${index + 1}`}
                </Title>
                <Notes $empty={!scene.notes.trim()}>{scene.notes.trim() || 'No notes for this scene.'}</Notes>
                {uses.length > 0 && (
                    <section aria-labelledby="run-uses">
                        <SectionLabel id="run-uses" className="tm-label">
                            In this scene
                        </SectionLabel>
                        <Chips>
                            {uses.map((row) => (
                                <li key={row.id}>
                                    <KeyedLink entry={toKeyedEntry(row)} preview={false} />
                                </li>
                            ))}
                        </Chips>
                    </section>
                )}
                {nextScene && <UpNext>Up next: {sceneTitle(nextScene, index + 1)}</UpNext>}
            </SceneMain>

            <Sound aria-labelledby="run-sound">
                <SectionLabel id="run-sound" className="tm-label">
                    Sound
                </SectionLabel>
                {ambiences.length > 1 ? (
                    <Switches role="group" aria-label="Ambiences in this scene">
                        {ambiences.map((row) => (
                            <SwitchButton
                                key={row.id}
                                type="button"
                                aria-pressed={sounding?.id === row.id}
                                onClick={() => setSounding(row)}
                            >
                                {row.name}
                            </SwitchButton>
                        ))}
                    </Switches>
                ) : sounding ? (
                    <AmbienceSlot>
                        <KeyedLink entry={toKeyedEntry(sounding)} preview={false} />
                        {ambiences.length === 0 && (
                            <Muted>This scene has no ambience, so the last one keeps playing.</Muted>
                        )}
                    </AmbienceSlot>
                ) : (
                    <Muted>No ambience picked for this scene. Play starts the default mix.</Muted>
                )}
                <Transport>
                    <PlayButton
                        type="button"
                        onClick={sound.toggle}
                        disabled={status.kind === 'loading'}
                        aria-pressed={sound.running}
                    >
                        {sound.running ? <Pause size={22} aria-hidden /> : <Play size={22} aria-hidden />}
                        {sound.running ? 'Pause' : 'Play'}
                    </PlayButton>
                    <PlayState $playing={sound.running} role="status">
                        {sound.running
                            ? 'Playing'
                            : status.kind === 'loading'
                            ? loadingText(status.loaded, status.total)
                            : status.kind === 'paused'
                            ? 'Paused'
                            : ''}
                    </PlayState>
                </Transport>
                <VolumeRow>
                    <Volume2 size={22} aria-hidden />
                    <span className="ds-sr-only">Volume</span>
                    <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={sound.volume}
                        onChange={(e) => sound.setVolume(Number(e.target.value))}
                        aria-valuetext={`${Math.round(sound.volume * 100)}%`}
                    />
                </VolumeRow>
                {playError && <Problem>The sounds didn&apos;t load: {playError}</Problem>}

                <div>
                    <SectionLabel as="h3" className="tm-label">
                        Effects
                    </SectionLabel>
                    {offered.length === 0 ? (
                        <Muted>No effects picked for this scene.</Muted>
                    ) : (
                        !sound.running && <Muted>Play the sound to use effects.</Muted>
                    )}
                </div>
                <Effects>
                    {offered.map((fx) => (
                        <li key={fx.key}>
                            <EffectButton
                                type="button"
                                onClick={() => sound.fire(fx)}
                                disabled={!sound.running}
                                aria-keyshortcuts={fx.shortcut}
                            >
                                <span>{fx.label}</span>
                                <Kbd aria-hidden>{fx.shortcut}</Kbd>
                                {sound.playing[fx.key] && (
                                    <Progress
                                        key={sound.playing[fx.key].id}
                                        $seconds={sound.playing[fx.key].seconds}
                                        aria-hidden
                                    />
                                )}
                            </EffectButton>
                        </li>
                    ))}
                </Effects>
            </Sound>
        </Stage>
    )
}
