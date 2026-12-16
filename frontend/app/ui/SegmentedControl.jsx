/**
 * Compact segmented pill switcher (Figgie / Linear style).
 */
export default function SegmentedControl({ label, value, onChange, options }) {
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
