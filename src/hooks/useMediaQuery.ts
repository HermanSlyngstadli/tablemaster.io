import { useEffect, useState } from 'react'

/** Whether a CSS media query matches, kept up to date as the window changes. */
export const useMediaQuery = (query: string) => {
    const [matches, setMatches] = useState(() => window.matchMedia(query).matches)

    useEffect(() => {
        const list = window.matchMedia(query)
        const onChange = () => setMatches(list.matches)
        onChange()
        list.addEventListener('change', onChange)
        return () => list.removeEventListener('change', onChange)
    }, [query])

    return matches
}
