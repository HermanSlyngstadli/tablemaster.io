import React from 'react'
import styled from 'styled-components'
import { AlertTriangle, CircleAlert } from 'lucide-react'

/*
 * Notice: Warning Wash with Warning Ink, an icon, and a short action.
 * `error` uses the danger colours, for things that went wrong.
 */
type Tone = 'warning' | 'error'

const Box = styled.div<{ $tone: Tone }>`
    display: flex;
    align-items: flex-start;
    gap: var(--tm-space-md);
    padding: 10px 14px;
    border-radius: var(--tm-radius-control);
    font: var(--tm-type-ui);
    font-weight: 400;
    background: ${(p) => (p.$tone === 'warning' ? 'var(--tm-warning-wash)' : 'var(--ds-color-danger-surface-tinted)')};
    color: ${(p) => (p.$tone === 'warning' ? 'var(--tm-warning-ink)' : 'var(--ds-color-danger-text-default)')};

    svg {
        flex-shrink: 0;
        margin-top: 2px;
    }

    a,
    button {
        color: inherit;
        font-weight: 500;
    }
`

const Text = styled.div`
    flex: 1;
    min-width: 0;
`

export const Notice = ({
    tone = 'warning',
    children,
    action,
}: {
    tone?: Tone
    children: React.ReactNode
    action?: React.ReactNode
}) => (
    <Box $tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
        {tone === 'warning' ? <AlertTriangle size={18} aria-hidden /> : <CircleAlert size={18} aria-hidden />}
        <Text>{children}</Text>
        {action}
    </Box>
)
