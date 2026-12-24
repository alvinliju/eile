export interface SegmentedOption<T = string> {
  value: T
  label: string
  count?: number | null
}

export interface SegmentedControlProps<T = string> {
  label: string
  value: T
  onChange: (value: T) => void
  options: SegmentedOption<T>[]
}

/**
 * Compact segmented pill switcher (Figgie / Linear style).
 */
export default function SegmentedControl<T = string>({
  label,
  value,
  onChange,
  options,
}: SegmentedControlProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(option => {
        const active = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={active}
            className={active ? 'segmented-item active' : 'segmented-item'}
            onClick={() => onChange(option.value)}
          >
            <span>{option.label}</span>
            {option.count != null && <span className="segmented-count">{option.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
