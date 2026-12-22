import React from 'react'
import { Link } from 'react-router-dom'
import styled from 'styled-components'
import { ArrowLeft } from 'lucide-react'

/*
 * The padded content column inside the AppShell: 32px sides and a 1240px
 * maximum width on desktop, 24px on tablet, 16px on phone. Tools that need
 * the full width (map generator, name generator) don't use it.
 */
export const WorkArea = styled.div`
    box-sizing: border-box;
    width: 100%;
    max-width: calc(var(--tm-content-max) + 2 * var(--tm-space-2xl));
    margin: 0 auto;
    padding: var(--tm-space-2xl);
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xl);

    @media (max-width: 1279px) {
        padding: var(--tm-space-xl);
    }

    @media (max-width: 767px) {
        padding: var(--tm-space-lg);
    }
`

const Header = styled.header`
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--tm-space-lg);
    flex-wrap: wrap;
`

const TitleBlock = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-sm);
    min-width: 0;
`

const Title = styled.h1`
    margin: 0;
    font: var(--tm-type-display);
    letter-spacing: var(--tm-type-display-tracking);

    @media (max-width: 767px) {
        font-size: 28px;
    }
`

const Description = styled.p`
    margin: 0;
    max-width: 68ch;
    font: var(--tm-type-body);
    color: var(--tm-ink-muted);
`

const Actions = styled.div`
    display: flex;
    gap: var(--tm-space-sm);
    flex-wrap: wrap;
`

const Back = styled(Link).attrs({ className: 'tm-hit' })`
    display: inline-flex;
    align-items: center;
    gap: var(--tm-space-xs);
    align-self: flex-start;
    font: var(--tm-type-ui);
    color: var(--tm-key);
    text-decoration: none;

    &:hover {
        text-decoration: underline;
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
        border-radius: var(--tm-radius-key);
    }
`

/** The page's h1 in Display style, with an optional back link, eyebrow, description and actions. */
export const PageHeader = ({
    title,
    eyebrow,
    description,
    back,
    actions,
}: {
    title: React.ReactNode
    /** A line above the title, outside the heading, such as an entry's key. */
    eyebrow?: React.ReactNode
    description?: React.ReactNode
    back?: { to: string; label: string }
    actions?: React.ReactNode
}) => (
    <Header>
        <TitleBlock>
            {back && (
                <Back to={back.to}>
                    <ArrowLeft size={16} aria-hidden />
                    {back.label}
                </Back>
            )}
            {eyebrow}
            <Title>{title}</Title>
            {description && <Description>{description}</Description>}
        </TitleBlock>
        {actions && <Actions>{actions}</Actions>}
    </Header>
)

/** Loading and empty messages inside a work area. */
export const StatusMessage = styled.p`
    margin: 0;
    font: var(--tm-type-body);
    color: var(--tm-ink-muted);
`

/**
 * A tool's narrow column beside its main one; stacks when the work area is
 * narrow. The narrow column is on the left (settings) unless aside is set.
 */
export const ToolColumns = ({ children, aside = false }: { children: React.ReactNode; aside?: boolean }) => (
    <div className="tm-tool">
        <div className={aside ? 'tm-tool-columns tm-tool-columns--aside' : 'tm-tool-columns'}>{children}</div>
    </div>
)
