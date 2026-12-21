import { IconTypes } from './IconTypes'

// Panel with a left column — the usual "toggle sidebar" glyph.
export const SidebarIcon = ({ color = '#000', size = 24 }: IconTypes) => {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="3" y="4" width="18" height="16" rx="2" stroke={color} strokeWidth="2" />
            <line x1="9" y1="4" x2="9" y2="20" stroke={color} strokeWidth="2" />
        </svg>
    )
}
