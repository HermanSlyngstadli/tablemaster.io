import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import '@digdir/designsystemet-css'
import './design-tokens-build/tablemaster.css'
import { ThemeProvider } from './contexts/ThemeContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { NameGeneratorPage } from './pages/NameGeneratorPage'
import { MainPage } from './pages/MainPage'
import { MapLandingPage } from './pages/MapLandingPage'
import { SoundscapePage } from './pages/SoundscapePage'
import { ShopLandingPage } from './pages/ShopLandingPage'
import { ShopPage } from './pages/ShopPage'
import { MakonosMap } from './pages/MakonosMap'
import { AnkrealMap } from './pages/AnkrealMap'
import { PirateMap } from './pages/PirateMap'
import { FantasyMap } from './pages/FantasyMap'
import { AdminPage } from './pages/AdminPage'
import { EditShopPage } from './pages/EditShopPage'
import { ShopViewPage } from './pages/ShopViewPage'
import { EditItemPage } from './pages/EditItemPage'
import { LoginPage } from './pages/LoginPage'
import { AuthProvider } from './contexts/AuthContext'

const router = createBrowserRouter([
    {
        path: '/',
        element: <MainPage />,
    },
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
        path: '/map/makonos',
        element: <MakonosMap />,
    },
    {
        path: '/map/ankreal',
        element: <AnkrealMap />,
    },
    {
        path: '/map/pirat',
        element: <PirateMap />,
    },
    {
        path: '/map/fantasy',
        element: <FantasyMap />,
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
        path: '/shop/:uuid',
        element: <ShopPage />,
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
    {
        path: '/admin/shop/new',
        element: (
            <ProtectedRoute requireAdmin>
                <EditShopPage />
            </ProtectedRoute>
        ),
    },
    {
        path: '/admin/shop/:shopId/edit',
        element: (
            <ProtectedRoute requireAdmin>
                <EditShopPage />
            </ProtectedRoute>
        ),
    },
    {
        path: '/admin/shop/:shopId',
        element: (
            <ProtectedRoute requireAdmin>
                <ShopViewPage />
            </ProtectedRoute>
        ),
    },
    {
        path: '/admin/shop/:shopId/item/:itemId/edit',
        element: (
            <ProtectedRoute requireAdmin>
                <EditItemPage />
            </ProtectedRoute>
        ),
    },
    {
        path: '/admin/shop/:shopId/item/new',
        element: (
            <ProtectedRoute requireAdmin>
                <EditItemPage />
            </ProtectedRoute>
        ),
    },
], {
    future: {
        v7_relativeSplatPath: true,
    },
})

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
        <ThemeProvider>
            {/* One provider for the whole app: the side menu's profile button
                needs auth state on every page, not just the admin routes. */}
            <AuthProvider>
                <RouterProvider router={router} />
            </AuthProvider>
        </ThemeProvider>
    </React.StrictMode>
)
