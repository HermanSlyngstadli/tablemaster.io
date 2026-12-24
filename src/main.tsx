import React, { lazy, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import { createBrowserRouter, Navigate, RouterProvider, useParams } from 'react-router-dom'
import '@digdir/designsystemet-css'
import './design-tokens-build/tablemaster.css'
import './styles/design.css'
import { ThemeProvider } from './contexts/ThemeContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { MainPage, ToolsPage } from './pages/MainPage'
import { AuthProvider } from './contexts/AuthContext'
import { CampaignProvider } from './contexts/CampaignContext'
import { LibraryProvider } from './contexts/LibraryContext'
import { AppShell } from './components/shell/AppShell'

// Each page loads on its own, so the 3D and map libraries only download where they are used.
const NameGeneratorPage = lazy(() => import('./pages/NameGeneratorPage').then((m) => ({ default: m.NameGeneratorPage })))
const MapLandingPage = lazy(() => import('./pages/MapLandingPage').then((m) => ({ default: m.MapLandingPage })))
const SoundscapePage = lazy(() => import('./pages/SoundscapePage').then((m) => ({ default: m.SoundscapePage })))
const ShopLandingPage = lazy(() => import('./pages/ShopLandingPage').then((m) => ({ default: m.ShopLandingPage })))
const ShopPage = lazy(() => import('./pages/ShopPage').then((m) => ({ default: m.ShopPage })))
const MakonosMap = lazy(() => import('./pages/MakonosMap').then((m) => ({ default: m.MakonosMap })))
const AnkrealMap = lazy(() => import('./pages/AnkrealMap').then((m) => ({ default: m.AnkrealMap })))
const PirateMap = lazy(() => import('./pages/PirateMap').then((m) => ({ default: m.PirateMap })))
const MakonosStandardMap = lazy(() => import('./pages/StandardMap').then((m) => ({ default: m.MakonosStandardMap })))
const PiratStandardMap = lazy(() => import('./pages/StandardMap').then((m) => ({ default: m.PiratStandardMap })))
const MapUploadPage = lazy(() => import('./pages/MapUploadPage').then((m) => ({ default: m.MapUploadPage })))
const MapViewPage = lazy(() => import('./pages/MapViewPage').then((m) => ({ default: m.MapViewPage })))
const FantasyMap = lazy(() => import('./pages/FantasyMap').then((m) => ({ default: m.FantasyMap })))
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })))
const EditShopPage = lazy(() => import('./pages/EditShopPage').then((m) => ({ default: m.EditShopPage })))
const ShopViewPage = lazy(() => import('./pages/ShopViewPage').then((m) => ({ default: m.ShopViewPage })))
const EditItemPage = lazy(() => import('./pages/EditItemPage').then((m) => ({ default: m.EditItemPage })))
const DesignReferencePage = lazy(() => import('./pages/DesignReferencePage').then((m) => ({ default: m.DesignReferencePage })))
const LibraryPage = lazy(() => import('./pages/LibraryPage').then((m) => ({ default: m.LibraryPage })))
const LibraryEntryPage = lazy(() => import('./pages/LibraryEntryPage').then((m) => ({ default: m.LibraryEntryPage })))
const SessionsPage = lazy(() => import('./pages/SessionsPage').then((m) => ({ default: m.SessionsPage })))
const SessionPage = lazy(() => import('./pages/SessionPage').then((m) => ({ default: m.SessionPage })))
const CampaignsPage = lazy(() => import('./pages/CampaignsPage').then((m) => ({ default: m.CampaignsPage })))
const RunPage = lazy(() => import('./pages/RunPage').then((m) => ({ default: m.RunPage })))
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })))

// /admin/shop/:id/... → /shop/:id/manage (or the same sub-page under /shop)
const OldAdminShopRedirect = () => {
    const { shopId = '', '*': rest = '' } = useParams()
    const to = rest.startsWith('item/') ? `/shop/${shopId}/items/${rest.slice('item/'.length)}` : rest === 'edit' ? `/shop/${shopId}/edit` : `/shop/${shopId}/manage`
    return <Navigate to={to} replace />
}

const router = createBrowserRouter([
    {
        // Every page inside the plum frame (header and tool rail).
        element: <AppShell />,
        children: [
            {
                path: '/',
                element: <MainPage />,
            },
            { path: '/tools', element: <ToolsPage /> },
            { path: '/sessions', element: <SessionsPage /> },
            { path: '/sessions/:number', element: <SessionPage /> },
            { path: '/campaigns', element: <CampaignsPage /> },
            {
                path: '/name-generator',
                element: <NameGeneratorPage />,
            },
            {
                // Name synth was merged into the name generator; keep old links working.
                path: '/name-synth',
                element: <Navigate to="/name-generator" replace />,
            },
            {
                path: '/map',
                element: <MapLandingPage />,
            },
            {
                path: '/map/fantasy',
                element: <FantasyMap />,
            },
            { path: '/map/upload', element: <MapUploadPage /> },
            {
                // An uploaded map by its key, such as /map/view/M7
                path: '/map/view/:code',
                element: <MapViewPage />,
            },
            {
                path: '/library',
                element: <LibraryPage />,
            },
            {
                // An entry by its key, such as /library/N12
                path: '/library/:code',
                element: <LibraryEntryPage />,
            },
            {
                // Reference for the design's components, with example content.
                path: '/design',
                element: <DesignReferencePage />,
            },
            {
                path: '/soundscape',
                element: <SoundscapePage />,
            },
            {
                path: '/shop',
                element: <ShopLandingPage />,
            },
            {
                // A new shop in the current campaign; admins add ?example=1 for an example shop
                path: '/shop/new',
                element: (
                    <ProtectedRoute>
                        <EditShopPage />
                    </ProtectedRoute>
                ),
            },
            {
                // What players see
                path: '/shop/:uuid',
                element: <ShopPage />,
            },
            // Managing a shop: its owner for a campaign shop, an admin for an example shop.
            {
                path: '/shop/:shopId/manage',
                element: (
                    <ProtectedRoute>
                        <ShopViewPage />
                    </ProtectedRoute>
                ),
            },
            {
                path: '/shop/:shopId/edit',
                element: (
                    <ProtectedRoute>
                        <EditShopPage />
                    </ProtectedRoute>
                ),
            },
            {
                path: '/shop/:shopId/items/new',
                element: (
                    <ProtectedRoute>
                        <EditItemPage />
                    </ProtectedRoute>
                ),
            },
            {
                path: '/shop/:shopId/items/:itemId/edit',
                element: (
                    <ProtectedRoute>
                        <EditItemPage />
                    </ProtectedRoute>
                ),
            },
            {
                path: '/admin/login',
                element: <LoginPage />,
            },
            {
                path: '/admin',
                element: (
                    <ProtectedRoute requireAdmin>
                        <AdminPage />
                    </ProtectedRoute>
                ),
            },
            // Old admin addresses, kept working for bookmarks
            { path: '/admin/shop/new', element: <Navigate to="/shop/new?example=1" replace /> },
            { path: '/admin/shop/:shopId/*', element: <OldAdminShopRedirect /> },
        ],
    },
    // Run mode fills the window at night, without the frame.
    { path: '/run', element: <RunPage /> },
    { path: '/run/:number', element: <RunPage /> },
    // The prepared maps fill the whole window, without the frame: Makonos and
    // Pirat remade as Voronoi maps, their drawings in Leaflet behind /drawn.
    { path: '/map/makonos', element: <MakonosStandardMap /> },
    { path: '/map/makonos/drawn', element: <MakonosMap /> },
    { path: '/map/pirat', element: <PiratStandardMap /> },
    { path: '/map/pirat/drawn', element: <PirateMap /> },
    {
        path: '/map/ankreal',
        element: <AnkrealMap />,
    },
], {
    future: {
        v7_relativeSplatPath: true,
    },
})

// One title per page, so tabs, history and screen readers can tell pages apart.
// Most specific patterns first.
const PAGE_TITLES: [RegExp, string][] = [
    [/^\/run/, 'Run mode'],
    [/^\/tools/, 'Tools'],
    [/^\/sessions\/.+/, 'Session'],
    [/^\/sessions/, 'Sessions'],
    [/^\/campaigns/, 'Campaigns'],
    [/^\/name-generator/, 'Name generator'],
    [/^\/map\/makonos\/drawn/, 'Makonos map, drawn'],
    [/^\/map\/makonos/, 'Makonos map'],
    [/^\/map\/ankreal/, 'Ankreal map'],
    [/^\/map\/pirat\/drawn/, 'Pirat map, drawn'],
    [/^\/map\/pirat/, 'Pirat map'],
    [/^\/map\/fantasy/, 'Map generator'],
    [/^\/map\/upload/, 'Upload a map'],
    [/^\/map\/view/, 'Map'],
    [/^\/map/, 'Maps'],
    [/^\/soundscape/, 'Soundscape'],
    [/^\/design/, 'Keyed links'],
    [/^\/library\/.+/, 'Library entry'],
    [/^\/library/, 'Library'],
    [/^\/shop\/new/, 'New shop'],
    [/^\/shop\/.+\/items\/new/, 'New item'],
    [/^\/shop\/.+\/items\/.+\/edit/, 'Edit item'],
    [/^\/shop\/.+\/edit/, 'Edit shop'],
    [/^\/shop\/.+\/manage/, 'Manage shop'],
    [/^\/shop\/.+/, 'Shop'],
    [/^\/shop/, 'Shops'],
    [/^\/admin\/login/, 'Admin login'],
    [/^\/admin/, 'Example shops'],
]

const setPageTitle = (pathname: string) => {
    const match = PAGE_TITLES.find(([pattern]) => pattern.test(pathname))
    document.title = match ? `${match[1]} · TableMaster` : 'TableMaster'
}

setPageTitle(router.state.location.pathname)
router.subscribe((state) => setPageTitle(state.location.pathname))

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
        <ThemeProvider>
            {/* One provider for the whole app: the side menu's profile button
                needs auth state on every page, not just the admin routes. */}
            <AuthProvider>
                <CampaignProvider>
                    <LibraryProvider>
                        {/* For the full-window maps; framed pages have their own fallback in AppShell. */}
                        <Suspense fallback={<div role="status" style={{ padding: 24 }}>Loading…</div>}>
                            <RouterProvider router={router} />
                        </Suspense>
                    </LibraryProvider>
                </CampaignProvider>
            </AuthProvider>
        </ThemeProvider>
    </React.StrictMode>
)
