import React, { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import styled from 'styled-components'
import { ImageOverlay, MapContainer, useMap, ZoomControl } from 'react-leaflet'
import L, { LatLngBounds } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ArrowLeft } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useLibrary } from '../contexts/LibraryContext'
import { isUploadedMap, MAP_LEVELS, mapImageUrl, readUploadedMap } from '../services/maps'
import { KEY_CATEGORIES, keyCode } from '../components/keys/keys'
import { KeyBadge } from '../components/keys/KeyBadge'
import { Notice } from '../components/Notice'
import { PageHeader, StatusMessage, WorkArea } from '../components/WorkArea'

/*
 * One viewer for every uploaded map (DESIGN.md, "One map layout at every
 * level"): the map fills the work area, a floating box top-left holds the way
 * back, the key and the title, and zoom sits bottom-right. Map units are the
 * picture's pixels, so the image always fits its stored size exactly.
 */

const Frame = styled.div`
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    background: var(--tm-ground-deep);

    .leaflet-container {
        flex: 1;
        height: auto;
        background: var(--tm-ground-deep);
        font: var(--tm-type-ui);
    }
`

const Floating = styled.div`
    position: absolute;
    z-index: 1000;
    top: var(--tm-space-lg);
    left: var(--tm-space-lg);
    max-width: min(420px, calc(100% - 2 * var(--tm-space-lg)));
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xs);
    padding: var(--tm-space-md) var(--tm-space-lg);
    background: var(--tm-surface);
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-panel);
    color: var(--tm-ink);
`

const Crumbs = styled.nav`
    display: flex;
    gap: var(--tm-space-md);
    font: var(--tm-type-ui);
    font-size: 15px;

    a {
        display: inline-flex;
        align-items: center;
        gap: var(--tm-space-xs);
        color: var(--tm-key);
        text-decoration: none;

        &:hover {
            text-decoration: underline;
        }
    }
`

const Title = styled.h1`
    margin: 0;
    display: flex;
    align-items: center;
    gap: var(--tm-space-sm);
    font: var(--tm-type-title);
    overflow-wrap: anywhere;
`

const Meta = styled.p`
    margin: 0;
    color: var(--tm-ink-muted);
    font-size: 15px;
`

const Loading = styled.p`
    position: absolute;
    inset: 0;
    margin: 0;
    display: grid;
    place-items: center;
    color: var(--tm-ink-muted);
    font: var(--tm-type-ui);
`

/** Fits the whole map in view when it opens and when the window changes size. */
const FitOnOpen = ({ bounds }: { bounds: LatLngBounds }) => {
    const map = useMap()
    useEffect(() => {
        map.fitBounds(bounds)
        map.setMinZoom(map.getBoundsZoom(bounds) - 1)
    }, [map, bounds])
    return null
}

export const MapViewPage = () => {
    const { code = '' } = useParams<{ code: string }>()
    const { user, loading: authLoading } = useAuth()
    const library = useLibrary()
    const row = library.findByCode(code)
    const map = row && isUploadedMap(row) ? readUploadedMap(row) : null
    const path = map?.image.path

    const [url, setUrl] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        setUrl(null)
        setError(null)
        if (!path) return
        let cancelled = false
        mapImageUrl(path).then(
            (u) => !cancelled && setUrl(u),
            (err: Error) => !cancelled && setError(err.message)
        )
        return () => {
            cancelled = true
        }
    }, [path])

    const width = map?.image.width ?? 1
    const height = map?.image.height ?? 1
    const bounds = useMemo(() => new LatLngBounds([0, 0], [height, width]), [width, height])
    const maxBounds = useMemo(() => bounds.pad(0.25), [bounds])

    const back = { to: '/map', label: 'Maps' }

    if (authLoading || library.loading) {
        return (
            <WorkArea>
                <StatusMessage role="status">Loading…</StatusMessage>
            </WorkArea>
        )
    }

    if (!user || !row || !map) {
        return (
            <WorkArea>
                <PageHeader title={code.toUpperCase()} back={back} />
                <Notice tone="error">
                    {!user
                        ? 'Sign in to see your maps.'
                        : row
                        ? `${code.toUpperCase()} is a generated map. Open it in the map generator.`
                        : `There's no map ${code.toUpperCase()} in this campaign. It may have been deleted.`}
                </Notice>
            </WorkArea>
        )
    }

    const keyText = keyCode({ category: 'M', number: row.number })
    const level = MAP_LEVELS.find((l) => l.value === map.level)?.label ?? 'Map'

    return (
        <Frame>
            <Floating>
                <Crumbs aria-label="Breadcrumbs">
                    <Link to="/map">
                        <ArrowLeft size={16} aria-hidden />
                        Maps
                    </Link>
                    <Link to={`/library/${keyText}`}>Details</Link>
                </Crumbs>
                <Title>
                    <span aria-hidden>
                        <KeyBadge category="M" />
                    </span>
                    <span className="ds-sr-only">
                        {KEY_CATEGORIES.M.singular} {row.number},
                    </span>
                    {row.name}
                </Title>
                <Meta className="tm-numerals">
                    {keyText} · {level} map
                </Meta>
            </Floating>

            {error && (
                <Loading role="alert">
                    <Notice tone="error">{error}</Notice>
                </Loading>
            )}
            {!url && !error && <Loading role="status">Loading map…</Loading>}

            {url && (
                <MapContainer
                    crs={L.CRS.Simple}
                    bounds={bounds}
                    maxBounds={maxBounds}
                    maxBoundsViscosity={0.8}
                    minZoom={-6}
                    maxZoom={3}
                    zoomSnap={0.25}
                    zoomDelta={0.5}
                    wheelPxPerZoomLevel={120}
                    attributionControl={false}
                    zoomControl={false}
                >
                    {/* Bottom-right, where DESIGN.md puts zoom on every map. */}
                    <ZoomControl position="bottomright" />
                    <ImageOverlay url={url} bounds={bounds} alt={`${row.name}, ${level.toLowerCase()} map`} />
                    <FitOnOpen bounds={bounds} />
                </MapContainer>
            )}
        </Frame>
    )
}
