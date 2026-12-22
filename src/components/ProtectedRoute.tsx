import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { Notice } from './Notice'
import { PageHeader, StatusMessage, WorkArea } from './WorkArea'

interface ProtectedRouteProps {
    children: React.ReactNode
    requireAdmin?: boolean
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, requireAdmin = false }) => {
    const { user, loading, isAdmin } = useAuth()

    if (loading) {
        return (
            <WorkArea>
                <StatusMessage role="status">Checking your sign-in…</StatusMessage>
            </WorkArea>
        )
    }

    if (!user) {
        return <Navigate to="/admin/login" replace />
    }

    if (requireAdmin && !isAdmin) {
        return (
            <WorkArea>
                <PageHeader title="Admin" />
                <Notice tone="error">This page is for admins. Your account doesn&apos;t have admin access.</Notice>
            </WorkArea>
        )
    }

    return <>{children}</>
}
