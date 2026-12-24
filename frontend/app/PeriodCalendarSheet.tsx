import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronUp } from 'lucide-react'
import { shiftMonth } from './dates'
import {
  computeProjectedContinuationDays,
  daysSetToPeriods,
  periodsToDaySet,
} from './dayIndex'
import { save } from './storage'
import { deletePeriod, writePeriod } from './journal'
import type { HistoryState } from './types'

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

interface MonthGridDay {
  num: number
  iso: string
}

interface MonthGrid {
  month: string
  label: string
  offset: number
  days: MonthGridDay[]
}

function buildMonthGrid(month: string): MonthGrid {
  const first = new Date(month + '-01T00:00:00Z')
  const last = new Date(first)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  const dayCount = last.getUTCDate()
  return {
    month,
    label: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    offset: first.getUTCDay(),
    days: Array.from({ length: dayCount }, (_, i) => ({
      num: i + 1,
      iso: month + '-' + String(i + 1).padStart(2, '0'),
    })),
  }
}

export interface PeriodCalendarSheetProps {
  history: HistoryState
  server?: boolean
  showEstimates?: boolean
  onClose: () => void
  onReload: () => void | Promise<void>
}

export default function PeriodCalendarSheet({
  history,
  server,
  showEstimates = true,
  onClose,
  onReload,
}: PeriodCalendarSheetProps) {
  void showEstimates
  const currentMonth = history.date.slice(0, 7)
  const [monthsBack, setMonthsBack] = useState(5)
  const [checked, setChecked] = useState<Set<string>>(() => periodsToDaySet(history.periods))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)
  const currentMonthRef = useRef<HTMLElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement | null>(null)

  useEffect(() => {
    headingRef.current?.focus()
    currentMonthRef.current?.scrollIntoView({ block: 'center' })
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [busy, onClose])

  const projected = useMemo(
    () =>
      computeProjectedContinuationDays(daysSetToPeriods(checked), history.summary, history.date, {
        showNextPeriod: false,
      }),
    [checked, history.summary, history.date],
  )

  const months = useMemo(() => {
    const list: MonthGrid[] = []
    for (let i = monthsBack; i >= 0; i--) {
      list.push(buildMonthGrid(shiftMonth(currentMonth, -i)))
    }
    return list
  }, [currentMonth, monthsBack])

  function toggleDay(iso: string) {
    setChecked(prev => {
      const next = new Set(prev)
      if (next.has(iso)) next.delete(iso)
      else next.add(iso)
      return next
    })
  }

  async function handleSave() {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const nextPeriods = daysSetToPeriods(checked)
      if (!server) {
        save(history, nextPeriods)
      } else {
        const existingByKey = new Map(
          history.periods.map(p => [`${p.start}|${p.end ?? ''}`, p]),
        )
        const nextByKey = new Map(
          nextPeriods.map(p => [`${p.start}|${p.end ?? ''}`, p]),
        )
        for (const [key, existing] of existingByKey) {
          if (!nextByKey.has(key)) {
            await deletePeriod(existing)
          }
        }
        for (const [key, next] of nextByKey) {
          if (!existingByKey.has(key)) {
            await writePeriod(next, null)
          }
        }
      }
      await onReload()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <section className="cal-view" aria-label="Log period calendar">
      <header className="cal-view-bar">
        <button type="button" className="btn-outline" disabled={busy} onClick={onClose}>
          Cancel
        </button>

        <div className="cal-view-title">
          <h2 ref={headingRef} tabIndex={-1}>Log period</h2>
          <small>Tap any past or current dates · scroll up for earlier months</small>
        </div>

        <button type="button" className="primary" disabled={busy} onClick={handleSave}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </header>

      {error && <p className="banner-error" role="alert">{error}</p>}

      <div className="cal-view-subbar">
        <div className="check-cal-weekdays" aria-hidden="true">
          {WEEKDAYS.map((letter, idx) => <span key={idx}>{letter}</span>)}
        </div>
        <div className="check-cal-legend" role="status">
          <span className="legend-dot-solid" aria-hidden="true" /> Recorded
          {projected.days.size > 0 && (
            <>
              <span className="legend-dot-dotted" aria-hidden="true" />
              {projected.isPersonal
                ? `Est. ${projected.expectedLength}-day avg (not saved)`
                : `Est. ${projected.expectedLength}-day guide (not saved)`}
            </>
          )}
        </div>
      </div>

      <div className="cal-view-scroll">
        <div className="cal-view-inner">
          <button
            type="button"
            className="check-cal-more"
            disabled={busy}
            onClick={() => setMonthsBack(n => n + 6)}
          >
            <ChevronUp size={15} /> Load 6 earlier months
          </button>

          {months.map(group => {
            const isCurrent = group.month === currentMonth
            return (
              <section
                key={group.month}
                className="check-cal-month"
                ref={isCurrent ? currentMonthRef : undefined}
              >
                <h3>{group.label}</h3>
                <div className="check-cal-grid">
                  {group.days.map((day, index) => {
                    const isFuture = day.iso > history.date
                    const isToday = day.iso === history.date
                    const isChecked = checked.has(day.iso)
                    const isProjected = !isChecked && projected.days.has(day.iso)
                    return (
                      <button
                        key={day.iso}
                        type="button"
                        disabled={isFuture}
                        aria-pressed={isChecked}
                        aria-current={isToday ? 'date' : undefined}
                        aria-label={
                          day.iso +
                          (isChecked ? ', period selected' : '') +
                          (isProjected ? ', estimated continuation, not saved' : '')
                        }
                        style={index === 0 ? { gridColumnStart: group.offset + 1 } : undefined}
                        className={[
                          'check-cal-day',
                          isChecked ? 'checked' : '',
                          isToday ? 'is-today' : '',
                          isProjected ? 'projected' : '',
                        ].filter(Boolean).join(' ')}
                        onClick={() => toggleDay(day.iso)}
                      >
                        {isToday && <span className="check-cal-today">TODAY</span>}
                        <span className="check-cal-num">{day.num}</span>
                        {(!isFuture || isProjected) && (
                          <span className="check-cal-circle" aria-hidden="true">
                            {isChecked && <Check size={16} strokeWidth={3} />}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      </div>
    </section>
  )
}
