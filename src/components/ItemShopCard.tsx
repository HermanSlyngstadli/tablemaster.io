import React from 'react'
import styled from 'styled-components'

type ItemShopCardProps = {
    heading: string
    tags: string
    itemCost: number
    imageURL: string | null
    onClick?: () => void
}

// A button, so the item can be opened from the keyboard as well.
const Card = styled.button`
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    padding: 0;
    overflow: hidden;
    box-sizing: border-box;
    background: var(--tm-surface);
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-panel);
    color: var(--tm-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;

    &:hover {
        border-color: var(--tm-hairline-strong);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }
`

const Picture = styled.div<{ $src: string | null }>`
    width: 100%;
    height: 180px;
    background-color: var(--tm-ground-deep);
    background-image: ${(p) => (p.$src ? `url(${p.$src})` : 'none')};
    background-size: contain;
    background-repeat: no-repeat;
    background-position: center;
    border-bottom: 1px solid var(--tm-hairline);
`

const Content = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-xs);
    flex: 1;
    padding: var(--tm-space-lg) 20px;
`

const Name = styled.span`
    font: var(--tm-type-title);
    font-size: 19px;
`

const Tags = styled.span`
    font: var(--tm-type-label);
    letter-spacing: var(--tm-type-label-tracking);
    text-transform: uppercase;
    color: var(--tm-ink-muted);
`

const Cost = styled.span`
    margin-top: auto;
    padding-top: var(--tm-space-sm);
    font: var(--tm-type-ui);
    font-weight: 700;
    font-variant-numeric: var(--tm-numerals);
`

export const ItemShopCard = ({ heading, tags, itemCost, imageURL, onClick }: ItemShopCardProps) => {
    const tagList = tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)

    return (
        <Card type="button" onClick={onClick}>
            <Picture $src={imageURL} aria-hidden />
            <Content>
                <Name>{heading}</Name>
                {tagList.length > 0 && <Tags>{tagList.join(' · ')}</Tags>}
                <Cost>{itemCost} gp</Cost>
            </Content>
        </Card>
    )
}
