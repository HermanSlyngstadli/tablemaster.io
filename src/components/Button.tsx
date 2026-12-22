import React from 'react'
import { Link, LinkProps } from 'react-router-dom'
import styled, { css } from 'styled-components'

/*
 * Buttons from DESIGN.md:
 *   primary  Module Plum, white Medium text (On Plum with plum text in dark)
 *   ghost    Surface with a Hairline border, Deep Stone on hover
 *   run      On Plum fill with plum text, for the header
 *   danger   for destructive actions only (The Earned Colour Rule)
 * 40px tall, 44px on touch widths. `icon` makes a square icon-only button,
 * which then needs an aria-label.
 */
export type ButtonVariant = 'primary' | 'ghost' | 'run' | 'danger'

type StyleProps = {
    $variant: ButtonVariant
    $icon: boolean
}

const variants: Record<ButtonVariant, ReturnType<typeof css>> = {
    primary: css`
        background: var(--tm-action);
        color: var(--tm-on-action);
        border-color: var(--tm-action);

        &:hover:not(:disabled) {
            background: var(--tm-action-hover);
            border-color: var(--tm-action-hover);
        }

        &:active:not(:disabled) {
            background: var(--tm-action-active);
        }
    `,
    ghost: css`
        background: var(--tm-surface);
        color: var(--tm-ink);
        border-color: var(--tm-hairline);

        &:hover:not(:disabled) {
            background: var(--tm-ground-deep);
        }

        &:active:not(:disabled) {
            background: var(--tm-surface-active);
        }
    `,
    run: css`
        height: 38px;
        padding: 0 14px 0 12px;
        background: var(--tm-on-plum);
        color: var(--tm-plum);
        border-color: var(--tm-on-plum);

        &:hover:not(:disabled) {
            background: #ffffff;
        }
    `,
    danger: css`
        background: var(--tm-surface);
        color: var(--ds-color-danger-text-subtle);
        border-color: var(--ds-color-danger-border-subtle);

        &:hover:not(:disabled) {
            background: var(--ds-color-danger-surface-tinted);
        }
    `,
}

const buttonStyles = css<StyleProps>`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--tm-space-sm);
    height: 40px;
    min-width: 40px;
    padding: ${(p) => (p.$icon ? '0' : '0 16px')};
    width: ${(p) => (p.$icon ? '40px' : 'auto')};
    box-sizing: border-box;
    border: 1px solid transparent;
    border-radius: var(--tm-radius-control);
    font: var(--tm-type-ui);
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 120ms ease;

    svg {
        flex-shrink: 0;
    }

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }

    &:disabled,
    &[aria-disabled='true'] {
        opacity: 0.5;
        cursor: not-allowed;
    }

    ${(p) => variants[p.$variant]}

    @media (max-width: 1279px) {
        height: 44px;
        min-width: 44px;
        width: ${(p) => (p.$icon ? '44px' : 'auto')};
    }

    @media (prefers-reduced-motion: reduce) {
        transition: none;
    }
`

const StyledButton = styled.button<StyleProps>`
    ${buttonStyles}
`

const StyledLink = styled(Link)<StyleProps>`
    ${buttonStyles}
`

type OwnProps = {
    variant?: ButtonVariant
    icon?: boolean
}

export type ButtonProps = OwnProps & React.ButtonHTMLAttributes<HTMLButtonElement>

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    // type="button" unless the caller says otherwise, so a button in a form doesn't submit it.
    ({ variant = 'primary', icon = false, ...rest }, ref) => (
        <StyledButton ref={ref} $variant={variant} $icon={icon} type="button" {...rest} />
    )
)
Button.displayName = 'Button'

/** A link that looks like a button, for navigation such as "New shop". */
export const ButtonLink = ({ variant = 'ghost', icon = false, ...rest }: OwnProps & LinkProps) => (
    <StyledLink $variant={variant} $icon={icon} {...rest} />
)
