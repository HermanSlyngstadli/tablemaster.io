import React, { useRef } from 'react'
import styled, { css } from 'styled-components'

/*
 * Deck parts: the instrument look shared by the Name generator, Soundscape and
 * run mode (DESIGN.md, Deck colours). A plum body, pads that light up off-white
 * when chosen, a dark display for results and mixer wells for settings.
 *
 * Every colour means one thing: a lit (Selected) pad is "this one" or the main
 * action; category colours are only a dot, an icon or a faint edge on an unlit
 * pad.
 */

/** The deck's body. Night tokens inside, so keys and text read on plum. */
export const DeckSurface = styled.div.attrs({ 'data-color-scheme': 'dark' })`
    flex: 1 0 auto;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding: 22px 26px 28px;
    background: linear-gradient(180deg, var(--tm-deck-body-top), var(--tm-deck-body) 30%, var(--tm-deck-body-bottom));
    color: var(--tm-on-plum);
    font-variant-numeric: lining-nums;

    @media (max-width: 767px) {
        padding: 16px 12px 20px;
        gap: 14px;
    }
`

/** The deck's title and a short line about what it does. */
export const DeckTitle = ({ title, subtitle }: { title: string; subtitle?: string }) => (
    <TitleRow>
        <h1>{title}</h1>
        {subtitle && <span>{subtitle}</span>}
    </TitleRow>
)

const TitleRow = styled.div`
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    column-gap: 14px;
    row-gap: 2px;

    h1 {
        margin: 0;
        font: 700 30px / 1 var(--tm-font);
        color: var(--tm-on-plum);
    }

    span {
        font-size: 16px;
        color: var(--tm-on-plum-muted);
    }
`

/** The dark, recessed screen that shows results. */
export const Display = styled.div`
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-radius: 10px;
    background: var(--tm-deck-display);
    box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.9), 0 0 0 1px var(--tm-deck-display-edge);
`

/** A recessed tray holding one group of settings. */
export const Well = styled.div`
    border-radius: 14px;
    background: var(--tm-deck-well);
    box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.7), 0 0 0 1px var(--tm-deck-well-edge);
    padding: 12px 14px 14px;
`

/** A well's small capitals heading. */
export const WellLabel = styled.h2`
    margin: 0;
    font: 700 13px / 1.3 var(--tm-font);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--tm-on-plum-muted);
`

export const WellHeader = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 24px;
    margin-bottom: 10px;
`

const unlit = css<{ $edge?: string }>`
    background: linear-gradient(180deg, var(--tm-deck-pad-top), var(--tm-deck-pad));
    color: var(--tm-on-plum);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), inset 0 -3px 0 rgba(0, 0, 0, 0.3),
        inset 0 0 0 1.5px color-mix(in srgb, ${(p) => p.$edge ?? 'var(--tm-on-plum-muted)'} 16%, transparent),
        0 8px 14px -8px rgba(0, 0, 0, 0.8);

    &:hover:not(:disabled) {
        background: linear-gradient(180deg, var(--tm-deck-pad-hover-top), var(--tm-deck-pad-hover));
    }
`

const glow = (colour: string) => css`
    background: radial-gradient(
        120% 90% at 50% 20%,
        color-mix(in srgb, ${colour}, #fff 18%),
        ${colour} 60%,
        color-mix(in srgb, ${colour} 80%, #000)
    );
    color: var(--tm-plum);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), inset 0 -3px 0 rgba(0, 0, 0, 0.2),
        0 0 0 1px color-mix(in srgb, ${colour} 70%, #000), 0 0 30px -6px ${colour};
`

const lit = glow('var(--tm-deck-selected)')
const live = glow('var(--tm-deck-live)')

/**
 * A pad: a physical-looking button. `$lit` lights it off-white (the chosen
 * option, or the screen's one main action). `$live` lights it green: it is
 * sounding now. `$edge` is a category colour for the faint edge of an unlit pad.
 */
export const Pad = styled.button.attrs({ type: 'button' })<{ $lit?: boolean; $live?: boolean; $edge?: string }>`
    position: relative;
    min-height: 44px;
    margin: 0;
    padding: 0 14px;
    border: 0;
    border-radius: 12px;
    font: 700 15px / 1.1 var(--tm-font);
    cursor: pointer;
    transition: transform 60ms ease-out;
    ${(p) => (p.$live ? live : p.$lit ? lit : unlit)}

    &:active:not(:disabled) {
        transform: translateY(1px);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }

    &:disabled {
        cursor: default;
        opacity: 0.45;
    }
`

/** A keyboard key shown inside a pad or next to a label. */
export const Kbd = styled.kbd<{ $onLit?: boolean }>`
    font: 700 13px / 1.4 var(--tm-font);
    padding: 1px 7px;
    border-radius: 4px;
    background: ${(p) => (p.$onLit ? 'rgba(28, 4, 19, 0.12)' : 'transparent')};
    border: ${(p) => (p.$onLit ? '0' : '1px solid var(--tm-plum-line)')};
    color: inherit;
`

/*
 * A fader: a native range input, so the keyboard and screen readers work as
 * they do for any slider, drawn as a recessed track with a metal cap.
 */
const thumb = css`
    width: 30px;
    height: 28px;
    border: 0;
    border-radius: 4px;
    background: linear-gradient(90deg, #6a6170, #3a3240 46%, #241d28 54%, #4a4250);
    box-shadow: 0 6px 10px -2px rgba(0, 0, 0, 0.75), inset 0 1px 0 rgba(255, 255, 255, 0.25);
    /* The white index line down the middle of the cap */
    background-image: linear-gradient(90deg, transparent 13px, #fff 13px, #fff 15px, transparent 15px),
        linear-gradient(90deg, #6a6170, #3a3240 46%, #241d28 54%, #4a4250);
    background-size: 100% calc(100% - 6px), 100% 100%;
    background-position: center, center;
    background-repeat: no-repeat;
    cursor: grab;
`

const track = css`
    height: 6px;
    border-radius: 3px;
    background: var(--tm-deck-fader-track);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.9);
`

const FaderInput = styled.input.attrs({ type: 'range' })`
    -webkit-appearance: none;
    appearance: none;
    display: block;
    width: 100%;
    height: 44px;
    margin: 0;
    background: transparent;
    cursor: pointer;

    &::-webkit-slider-runnable-track {
        ${track}
    }
    &::-moz-range-track {
        ${track}
    }
    &::-webkit-slider-thumb {
        -webkit-appearance: none;
        margin-top: -11px;
        ${thumb}
    }
    &::-moz-range-thumb {
        ${thumb}
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
        border-radius: 4px;
    }
`

const FaderBlock = styled.div`
    display: flex;
    flex-direction: column;
    gap: 2px;
`

const FaderLabel = styled.label`
    font: 700 16px / 1.3 var(--tm-font);
    color: var(--tm-on-plum);
`

const FaderCaption = styled.p`
    margin: 0;
    font-size: 14px;
    line-height: 1.35;
    color: var(--tm-on-plum-muted);
`

const FaderEnds = styled.div`
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: -4px;
    font-size: 14px;
    color: var(--tm-on-plum-muted);
`

/** A labelled fader with words at each end ("Soft … Hard"). */
export const Fader = ({
    id,
    label,
    caption,
    from,
    to,
    min,
    max,
    step,
    value,
    onChange,
}: {
    id: string
    label: string
    caption?: string
    from: string
    to: string
    min: number
    max: number
    step: number
    value: number
    onChange: (value: number) => void
}) => {
    const share = Math.round(((value - min) / (max - min)) * 100)
    return (
        <FaderBlock>
            <FaderLabel htmlFor={id}>{label}</FaderLabel>
            {caption && <FaderCaption id={`${id}-caption`}>{caption}</FaderCaption>}
            <FaderInput
                id={id}
                min={min}
                max={max}
                step={step}
                value={value}
                aria-describedby={caption ? `${id}-caption` : undefined}
                aria-valuetext={`${share} of 100, between ${from} and ${to}`}
                onChange={(e) => onChange(Number(e.target.value))}
            />
            <FaderEnds aria-hidden>
                <span>{from}</span>
                <span>{to}</span>
            </FaderEnds>
        </FaderBlock>
    )
}

/** A line on the display that says something went wrong or changed. */
export const DisplayNotice = styled.div<{ $tone?: 'info' | 'error' }>`
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: 10px 12px 0;
    padding: 8px 8px 8px 14px;
    border-radius: 8px;
    background: ${(p) => (p.$tone === 'error' ? 'var(--tm-deck-error-wash)' : 'var(--tm-deck-row-lit)')};
    box-shadow: inset 0 0 0 1px
        ${(p) =>
            p.$tone === 'error'
                ? 'color-mix(in srgb, var(--tm-deck-error) 35%, transparent)'
                : 'var(--tm-deck-row-lit-edge)'};
    font-size: 15px;
    line-height: 1.35;
    color: var(--tm-on-plum-muted);

    strong {
        color: ${(p) => (p.$tone === 'error' ? 'var(--tm-deck-error)' : 'var(--tm-on-plum)')};
        font-weight: 700;
    }

    > div {
        flex: 1 1 260px;
        min-width: 0;
    }
`

/** A quiet text button for the display: Undo, Try again, Not now. */
export const TextButton = styled.button.attrs({ type: 'button' })`
    min-height: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--tm-on-plum);
    font: 700 14px / 1 var(--tm-font);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;

    &:hover {
        background: var(--tm-deck-row-button);
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 0;
    }

    &:disabled {
        cursor: default;
        opacity: 0.6;
    }
`

/** True when a key press belongs to a field or a control, not to a deck shortcut. */
export const isFieldKey = (target: EventTarget | null) => {
    const el = target as HTMLElement | null
    if (!el) return false
    return (
        el.isContentEditable ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        (el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range')
    )
}

export const DeckIcon = ({ children, size = 20 }: { children: React.ReactNode; size?: number }) => (
    <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
    >
        {children}
    </svg>
)

/**
 * A row of pads that work as radio buttons: one is lit, arrow keys move
 * between them. `container` is the element that lays them out.
 */
export function RadioPads<T extends string>({
    label,
    value,
    options,
    onChange,
    renderPad,
    container: Container = 'div',
}: {
    label: string
    value: T
    options: T[]
    onChange: (value: T) => void
    renderPad: (
        option: T,
        props: React.ComponentProps<typeof Pad> & { ref: React.Ref<HTMLButtonElement> }
    ) => React.ReactNode
    container?: React.ElementType
}) {
    const refs = useRef<(HTMLButtonElement | null)[]>([])
    const onKeyDown = (e: React.KeyboardEvent, index: number) => {
        const step =
            e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        e.preventDefault()
        const next = (index + step + options.length) % options.length
        onChange(options[next])
        refs.current[next]?.focus()
    }
    return (
        <Container role="radiogroup" aria-label={label}>
            {options.map((option, i) =>
                renderPad(option, {
                    ref: (el: HTMLButtonElement | null) => {
                        refs.current[i] = el
                    },
                    role: 'radio',
                    'aria-checked': option === value,
                    tabIndex: option === value ? 0 : -1,
                    $lit: option === value,
                    onClick: () => onChange(option),
                    onKeyDown: (e: React.KeyboardEvent) => onKeyDown(e, i),
                })
            )}
        </Container>
    )
}

/*
 * A rotary knob (Volume, Overall weather). A slider to assistive tech and the
 * keyboard: arrows step, Page Up and Down take big steps, Home and End go to
 * the ends. With a pointer, drag up or down.
 */
const KNOB_SWEEP = 270
const KNOB_DOTS = 11

const KnobBox = styled.div<{ $size: number }>`
    position: relative;
    flex: none;
    width: ${(p) => p.$size}px;
    height: ${(p) => p.$size}px;
    border-radius: 50%;
    touch-action: none;
    cursor: ns-resize;

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
    }
`

const KnobCap = styled.div<{ $light: boolean }>`
    position: absolute;
    inset: 18%;
    border-radius: 50%;
    background: ${(p) =>
        p.$light
            ? 'radial-gradient(circle at 35% 28%, #f6eff3, #cbb9c4 60%, #a8949f)'
            : 'radial-gradient(circle at 35% 28%, #6a3a58, #3d2033 60%, #24101c)'};
    box-shadow: 0 8px 14px -5px rgba(0, 0, 0, 0.8), 0 0 0 1px #12040c,
        inset 0 1px 0 ${(p) => (p.$light ? '#fff' : 'rgba(255, 255, 255, 0.25)')};

    span {
        position: absolute;
        left: 50%;
        top: 7%;
        width: 3px;
        height: 28%;
        margin-left: -1.5px;
        border-radius: 2px;
        background: ${(p) => (p.$light ? 'var(--tm-plum)' : 'var(--tm-on-plum)')};
    }
`

export const Knob = ({
    label,
    value,
    onChange,
    valueText,
    size = 84,
    light = false,
    dotColour = 'var(--tm-deck-sky)',
    labelledBy,
}: {
    label?: string
    /** 0–1 */
    value: number
    onChange: (value: number) => void
    valueText: string
    size?: number
    light?: boolean
    dotColour?: string
    labelledBy?: string
}) => {
    const drag = useRef<{ y: number; value: number } | null>(null)
    const set = (v: number) => onChange(Math.round(Math.min(1, Math.max(0, v)) * 100) / 100)
    const onKeyDown = (e: React.KeyboardEvent) => {
        const steps: Record<string, number> = {
            ArrowUp: 0.01,
            ArrowRight: 0.01,
            ArrowDown: -0.01,
            ArrowLeft: -0.01,
            PageUp: 0.1,
            PageDown: -0.1,
        }
        if (e.key in steps) set(value + steps[e.key])
        else if (e.key === 'Home') set(0)
        else if (e.key === 'End') set(1)
        else return
        e.preventDefault()
    }
    const angle = -KNOB_SWEEP / 2 + value * KNOB_SWEEP
    const radius = size / 2 - 3
    return (
        <KnobBox
            $size={size}
            role="slider"
            tabIndex={0}
            aria-label={label}
            aria-labelledby={labelledBy}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(value * 100)}
            aria-valuetext={valueText}
            onKeyDown={onKeyDown}
            onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = { y: e.clientY, value }
            }}
            onPointerMove={(e) => {
                if (drag.current) set(drag.current.value + (drag.current.y - e.clientY) / 180)
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
        >
            <svg aria-hidden="true" width={size} height={size} style={{ position: 'absolute', inset: 0 }}>
                {Array.from({ length: KNOB_DOTS }, (_, i) => {
                    const share = i / (KNOB_DOTS - 1)
                    const a = ((-KNOB_SWEEP / 2 + share * KNOB_SWEEP - 90) * Math.PI) / 180
                    const on = share <= value + 0.001 && value > 0
                    return (
                        <circle
                            key={i}
                            cx={size / 2 + radius * Math.cos(a)}
                            cy={size / 2 + radius * Math.sin(a)}
                            r={2.2}
                            fill={on ? dotColour : 'var(--tm-plum-line)'}
                        />
                    )
                })}
            </svg>
            <KnobCap $light={light} style={{ transform: `rotate(${angle}deg)` }}>
                <span />
            </KnobCap>
        </KnobBox>
    )
}

/*
 * A vertical fader for a mixer channel: a native range input stood on end,
 * so keyboard and screen readers treat it as any slider. Bottom is 0.
 */
const vThumb = css`
    width: 30px;
    height: 22px;
    border: 0;
    border-radius: 4px;
    background-image: linear-gradient(180deg, transparent 10px, #fff 10px, #fff 12px, transparent 12px),
        linear-gradient(180deg, #6a6170, #3a3240 46%, #241d28 54%, #4a4250);
    background-size: calc(100% - 6px) 100%, 100% 100%;
    background-position: center, center;
    background-repeat: no-repeat;
    box-shadow: 0 6px 10px -2px rgba(0, 0, 0, 0.75), inset 0 1px 0 rgba(255, 255, 255, 0.25);
    cursor: grab;
`

const vTrack = css`
    width: 6px;
    border-radius: 3px;
    background: var(--tm-deck-fader-track);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.9);
`

export const VerticalFader = styled.input.attrs({ type: 'range' })<{ $height?: number }>`
    -webkit-appearance: none;
    appearance: none;
    writing-mode: vertical-lr;
    direction: rtl;
    display: block;
    width: 34px;
    height: ${(p) => p.$height ?? 140}px;
    margin: 0;
    background: transparent;
    cursor: pointer;

    &::-webkit-slider-runnable-track {
        ${vTrack}
    }
    &::-moz-range-track {
        ${vTrack}
        height: 100%;
    }
    &::-webkit-slider-thumb {
        -webkit-appearance: none;
        margin-left: -12px;
        ${vThumb}
    }
    &::-moz-range-thumb {
        ${vThumb}
    }

    &:focus-visible {
        outline: 2px solid var(--tm-key);
        outline-offset: 2px;
        border-radius: 4px;
    }
`
