import { useCallback, useEffect, useState } from 'react'
import { useCampaign } from '../../contexts/CampaignContext'
import { listSessions, Session, sceneTitle } from '../../services/sessions'

/** "Friday 8 January, 19:00"; the year only when it isn't this year. */
export const formatWhen = (iso: string) => {
    const date = new Date(iso)
    const sameYear = date.getFullYear() === new Date().getFullYear()
    const day = date.toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        ...(sameYear ? {} : { year: 'numeric' }),
    })
    const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    return `${day}, ${time}`
}

export const sceneCount = (n: number) => (n === 1 ? '1 scene' : `${n} scenes`)

/**
 * The session to show first: the next one with a date still ahead, else the
 * newest. `upcoming` says which, for the label (NEXT SESSION or LATEST SESSION).
 */
export const pickNextSession = (sessions: Session[], now = Date.now()) => {
    // A session still counts as next on the evening it's played.
    const ahead = sessions
        .flatMap((s) => (s.scheduled_at ? [{ s, at: s.scheduled_at }] : []))
        .filter(({ at }) => new Date(at).getTime() >= now - 6 * 60 * 60 * 1000)
        .sort((a, b) => a.at.localeCompare(b.at))
        .map(({ s }) => s)
    if (ahead.length > 0) return { session: ahead[0], upcoming: true }
    const newest = [...sessions].sort((a, b) => b.number - a.number)[0]
    return newest ? { session: newest, upcoming: false } : null
}

/** A gap in prep: what's missing, and where to fix it. */
export type Gap = { id: string; message: string; action: string; to: string }

export const sessionGaps = (session: Session): Gap[] => {
    const base = `/sessions/${session.number}`
    if (session.scenes.length === 0) {
        return [
            {
                id: `${session.id}-no-scenes`,
                message: `${session.title.trim() || `Session ${session.number}`} has no scenes yet.`,
                action: 'Add one',
                to: `${base}#add-scene`,
            },
        ]
    }
    return session.scenes.flatMap((scene, i) =>
        scene.ambiences.length > 0
            ? []
            : [
                  {
                      id: `${scene.id}-ambience`,
                      message: `${sceneTitle(scene, i)} has no ambience yet.`,
                      action: 'Pick one',
                      to: `${base}#scene-${i + 1}`,
                  },
              ]
    )
}

/** The current campaign's sessions. */
export const useSessions = () => {
    const { campaign, loading: campaignLoading } = useCampaign()
    const campaignId = campaign?.id ?? null
    const [sessions, setSessions] = useState<Session[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const reload = useCallback(async () => {
        if (!campaignId) {
            setSessions([])
            return
        }
        setSessions(await listSessions(campaignId))
    }, [campaignId])

    useEffect(() => {
        if (campaignLoading) return
        let cancelled = false
        setLoading(true)
        const load = campaignId ? listSessions(campaignId) : Promise.resolve([])
        load.then(
            (list) => {
                if (cancelled) return
                setSessions(list)
                setError(null)
            },
            (err: Error) => !cancelled && setError(err.message)
        ).finally(() => !cancelled && setLoading(false))
        return () => {
            cancelled = true
        }
    }, [campaignId, campaignLoading])

    return { sessions, loading: loading || campaignLoading, error, reload }
}
