import React, { createContext, useContext, useEffect, useState } from 'react'
import { User, Session } from '@supabase/supabase-js'
import { supabase } from '../supabaseClient'

interface AuthContextType {
    user: User | null
    session: Session | null
    loading: boolean
    signInWithGoogle: (redirectTo?: string) => Promise<{ error: any }>
    signOut: () => Promise<void>
    isAdmin: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const useAuth = () => {
    const context = useContext(AuthContext)
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider')
    }
    return context
}

interface AuthProviderProps {
    children: React.ReactNode
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null)
    const [session, setSession] = useState<Session | null>(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        // Get initial session
        supabase.auth.getSession().then(({ data: { session } }) => {
            setSession(session)
            setUser(session?.user ?? null)
            setLoading(false)
        })

        // Listen for auth changes
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
            setSession(session)
            setUser(session?.user ?? null)
            setLoading(false)
        })

        return () => subscription.unsubscribe()
    }, [])

    // Defaults to the admin area (the login page's flow); the side menu passes
    // the current page so users come back to where they signed in.
    const signInWithGoogle = async (redirectTo = `${window.location.origin}/admin`) => {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo,
            },
        })
        return { error }
    }

    const signOut = async () => {
        await supabase.auth.signOut()
    }

    // Only app_metadata counts: it can be set solely server-side, whereas
    // user_metadata is editable by the user. Matches the RLS policies in
    // supabase/migrations/20261221120000_restrict_shop_writes_to_admins.sql.
    const isAdmin = user?.app_metadata?.role === 'admin'

    const value = {
        user,
        session,
        loading,
        signInWithGoogle,
        signOut,
        isAdmin,
    }

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
