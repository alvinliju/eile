import { X } from 'lucide-react'

export interface DateFieldProps {
  id: string
  name?: string
  label: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  min?: string
  max?: string
  required?: boolean
  clearable?: boolean
  hint?: string
}

/**
 * Native civil-date input (YYYY-MM-DD) with optional clear button.
 */
export default function DateField({
  id,
  name,
  label,
  value,
  defaultValue,
  onChange,
  min = '0001-01-01',
  max,
  required = false,
  clearable = false,
  hint,
}: DateFieldProps) {
  const isControlled = value !== undefined
  const showClear = clearable && isControlled && Boolean(value)

  return (
    <div className="date-field">
      <label htmlFor={id}>{label}</label>
      <div className="date-field-row">
        <input
          id={id}
          name={name}
          type="date"
          min={min}
          max={max}
          required={required}
          value={isControlled ? value : undefined}
          defaultValue={isControlled ? undefined : defaultValue}
          onChange={onChange ? event => onChange(event.target.value) : undefined}
        />
        {showClear && (
          <button
            type="button"
            className="date-field-clear"
            aria-label={'Clear ' + label.toLowerCase()}
            onClick={() => onChange?.('')}
          >
            <X size={15} />
          </button>
        )}
      </div>
      {hint && <small className="date-field-hint">{hint}</small>}
    </div>
  )
}
