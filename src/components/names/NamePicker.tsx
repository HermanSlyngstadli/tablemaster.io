import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import styled from 'styled-components'
import { Field, Label, Textfield } from '@digdir/designsystemet-react'
import { RefreshCw } from 'lucide-react'
import { Button } from '../Button'
import { SourceSelect } from './SourceSelect'
import { PLACES, quickNames, Source } from '../../names/sources'
import { basisKey, basisLabel, basisList, NameBasis } from '../../mapgen/nameIdeas'

/*
 * The name generator, cut down to fit a tool panel: pick a style, pick one of
 * a handful of names (or keep the current one, or type your own). The full
 * generator, with blending and the fine controls, stays on its own page.
 */

const COUNT = 8

const Stack = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--tm-space-lg);
`

const Choices = styled.fieldset`
    margin: 0;
    padding: 0;
    border: none;
    min-width: 0;

    legend {
        padding: 0;
        margin-bottom: var(--tm-space-sm);
        font: var(--tm-type-ui);
        font-weight: 600;
    }
`

const ChoiceList = styled.div`
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--tm-space-xs);
`

const Choice = styled.label`
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 44px;
    padding: 6px 10px;
    border: 1px solid var(--tm-hairline);
    border-radius: var(--tm-radius-control);
    background: var(--tm-surface);
    cursor: pointer;
    font-size: 16px;
    overflow-wrap: anywhere;

    &:hover {
        background: var(--tm-surface-hover);
    }

    &:has(input:checked) {
        background: var(--tm-selected-wash);
        border-color: var(--tm-ink);
        box-shadow: inset 0 0 0 1px var(--tm-ink);
    }

    &:has(input:focus-visible) {
        outline: 2px solid var(--tm-ink);
        outline-offset: 2px;
    }

    input {
        position: absolute;
        opacity: 0;
        pointer-events: none;
    }

    small {
        font-size: 13px;
        color: var(--tm-ink-muted);
    }
`

const Wide = styled(Choice)`
    grid-column: 1 / -1;
`

const More = styled.div`
    margin-top: var(--tm-space-sm);
`

type NamePickerProps = {
    /** The name it has now, offered first so keeping it is one click. */
    current: string
    /** A key in PLACES. */
    initialStyle: string
    /** A culture on the map with its own mix, offered first and picked. */
    culture?: { name: string; basis: NameBasis } | null
    value: string
    onChange: (name: string, style: string | null) => void
}

export const NamePicker = ({ current, initialStyle, culture, value, onChange }: NamePickerProps) => {
    const id = useId()
    const sources = useMemo<Record<string, Source>>(
        () =>
            culture
                ? {
                      culture: {
                          label: `${culture.name} (${basisLabel(culture.basis)})`,
                          group: 'This map',
                          list: basisList(culture.basis),
                      },
                      ...PLACES,
                  }
                : PLACES,
        [culture?.name, culture && basisKey(culture.basis)]
    )
    const [style, setStyle] = useState(culture ? 'culture' : PLACES[initialStyle] ? initialStyle : 'nordic')
    const [names, setNames] = useState<string[]>([])
    const [typed, setTyped] = useState('')

    // A new batch whenever the style changes; "More names" rolls on demand.
    const roll = useCallback(
        () => setNames(quickNames((sources[style] ?? PLACES.nordic).list, COUNT, [current])),
        [sources, style, current]
    )
    useEffect(roll, [roll])

    const pick = (name: string, fromStyle: string | null) => {
        setTyped('')
        onChange(name, fromStyle)
    }

    return (
        <Stack>
            <Field>
                <Label htmlFor={`${id}-style`}>Style</Label>
                <SourceSelect id={`${id}-style`} value={style} onChange={setStyle} sources={sources} />
            </Field>

            <Choices>
                <legend>Pick a name</legend>
                <ChoiceList>
                    <Wide>
                        <input
                            type="radio"
                            name={`${id}-name`}
                            checked={!typed && value === current}
                            onChange={() => pick(current, null)}
                        />
                        {current}
                        <small>The name on the map now</small>
                    </Wide>
                    {names.map((name) => (
                        <Choice key={name}>
                            <input
                                type="radio"
                                name={`${id}-name`}
                                checked={!typed && value === name}
                                onChange={() => pick(name, style)}
                            />
                            {name}
                        </Choice>
                    ))}
                </ChoiceList>
                <More>
                    <Button type="button" variant="ghost" onClick={roll}>
                        <RefreshCw size={18} aria-hidden /> More names
                    </Button>
                </More>
            </Choices>

            <Textfield
                label="Or type your own"
                value={typed}
                maxLength={80}
                onChange={(e) => {
                    setTyped(e.target.value)
                    onChange(e.target.value, null)
                }}
            />
        </Stack>
    )
}
