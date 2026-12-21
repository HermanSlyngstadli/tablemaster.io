import { IconTypes } from './IconTypes'

export const UserIcon = ({ color = '#000', size = 24 }: IconTypes) => {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="8" r="4" stroke={color} strokeWidth="2" />
            <path d="M4 21a8 8 0 0 1 16 0" stroke={color} strokeWidth="2" strokeLinecap="round" />
        </svg>
    )
}
