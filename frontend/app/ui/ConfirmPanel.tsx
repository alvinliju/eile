import { useEffect, useRef } from 'react'
import { observationLabels } from '../dayIndex'
import type { Observation, Period } from '../types'

export interface ConfirmPanelProps {
  message: string
  periods?: Period[] | null
  observations?: Observation[] | null
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  onCancel?: () => void
  onConfirm?: () => void
}

/**
 * Reusable destructive-action confirmation block with exact affected previews.
 */
export default function ConfirmPanel({
  message,
  periods = null,
  observations = null,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  busy = false,
  onCancel,
  onConfirm,
}: ConfirmPanelProps) {
  const focusRef = useRef<HTMLParagraphElement | null>(null)

  useEffect(() => {
    focusRef.current?.focus()
  }, [message])

  return (
    <section className="confirm-panel" aria-live="polite">
      <p ref={focusRef} tabIndex={-1}>{message}</p>

      {periods !== null && (
        <div className="deletion-preview">
          <strong>
            {periods.length
              ? `Periods affected (${periods.length})`
              : 'No periods will be deleted.'}
          </strong>
          {periods.length > 0 && (
            <ul>
              {periods.map(period => (
                <li key={period.start}>
                  {period.start}{period.end ? ' – ' + period.end : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {observations && observations.length > 0 && (
        <div className="deletion-preview">
          <strong>Observations affected ({observations.length})</strong>
          <ul>
            {observations.map(row => (
              <li key={row.day + row.kind}>
                {row.day} · {observationLabels[row.kind] ?? row.kind}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="confirm-actions">
        <button type="button" disabled={busy} onClick={onCancel}>{cancelLabel}</button>
        <button
          type="button"
          className={danger ? 'danger-solid' : 'primary'}
          disabled={busy}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </section>
  )
}
