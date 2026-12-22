import { Select } from '@digdir/designsystemet-react'
import type { Source } from '../../names/sources'

const groupSources = (sources: Record<string, Source>) => {
    const groups = new Map<string, [string, Source][]>()
    for (const entry of Object.entries(sources)) {
        const list = groups.get(entry[1].group) ?? []
        list.push(entry)
        groups.set(entry[1].group, list)
    }
    return [...groups.entries()]
}

export const SourceSelect = ({
    id,
    value,
    onChange,
    sources,
    allowNone,
}: {
    id: string
    value: string
    onChange: (value: string) => void
    sources: Record<string, Source>
    allowNone?: boolean
}) => {
    const groups = groupSources(sources)
    const renderOptions = (entries: [string, Source][]) =>
        entries.map(([key, { label }]) => (
            <Select.Option key={key} value={key}>
                {label}
            </Select.Option>
        ))

    return (
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
            {allowNone && <Select.Option value="">None</Select.Option>}
            {groups.length === 1
                ? renderOptions(groups[0][1])
                : groups.map(([group, entries]) => (
                      <Select.Optgroup key={group} label={group}>
                          {renderOptions(entries)}
                      </Select.Optgroup>
                  ))}
        </Select>
    )
}
