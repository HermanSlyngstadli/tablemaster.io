import { createClient } from '@supabase/supabase-js'
import { Database } from './database-generated.types'

// Supabase's default lock uses the browser's Navigator LockManager. In Firefox,
// the background token refresh then logs "Acquiring an exclusive Navigator
// LockManager lock … immediately failed" as an uncaught error whenever the lock
// is briefly busy, even though the library handles it. This lock does the same
// job inside one tab without the LockManager. Across tabs, Supabase's refresh
// token reuse window covers two tabs refreshing at once.
let tail: Promise<unknown> = Promise.resolve()
let pending = 0

const tabLock = async <R>(_name: string, acquireTimeout: number, fn: () => Promise<R>): Promise<R> => {
    if (acquireTimeout === 0 && pending > 0) {
        // Same contract as Supabase's own locks: callers check isAcquireTimeout
        // and skip quietly (the refresh tick just tries again later).
        throw Object.assign(new Error('Auth lock is busy'), { isAcquireTimeout: true })
    }

    pending++
    const previous = tail
    let release!: () => void
    tail = new Promise<void>((resolve) => (release = resolve))

    try {
        await previous
        return await fn()
    } finally {
        pending--
        release()
    }
}

export const supabase = createClient<Database>(
    import.meta.env.VITE_SUPABASE_PROJECT_URL,
    import.meta.env.VITE_SUPABASE_ANONYMOUS_KEY,
    { auth: { lock: tabLock } }
)
