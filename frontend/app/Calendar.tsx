import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, CircleDot, Droplet, Droplets, Plus, type LucideIcon } from 'lucide-react'
import { daysBetween, formatDay, offsetDay, shiftMonth } from './dates'
import {
  computeCycleEstimates,
  computeProjectedContinuationDays,
  daysSetToPeriods,
  getCycleFertileWindow,
  getDayState,
  periodsToDaySet,
  type DayIndexEntry,
} from './dayIndex'
import { save } from './storage'
import { DailyLog } from './TodayView'
import type { HistoryState, Observation } from './types'

interface FlowTile {
  kind: string
  label: string
  icon: LucideIcon
}

const FLOW_TILES: FlowTile[] = [
  { kind: 'flow_light', label: 'Light', icon: Droplet },
  { kind: 'flow_medium', label: 'Medium', icon: Droplets },
  { kind: 'flow_heavy', label: 'Heavy', icon: Droplets },
  { kind: 'spotting', label: 'Spotting', icon: CircleDot },
]
const FLOW_INTENSITY = new Set(['flow_light', 'flow_medium', 'flow_heavy'])

function toneForCategory(catId: string): string {
  if (catId === 'flow' || catId === 'symptoms') return 'dot-rose'
  if (catId === 'mood' || catId === 'energy') return 'dot-amber'
  return 'dot-teal'
}

interface AutoSpan {
  start: string
  end: string
  days: string[]
}

interface CloseGap {
  from: string
  to: string
  spanStart: string
  spanEnd: string
  gapDays: number
}

export interface CalendarProps {
  day: string
  dayIndex: Map<string, DayIndexEntry>
  setDay: (date: string) => void
  history: HistoryState
  logPeriod: () => void
  logDay: (category?: string) => void
  showEstimates: boolean
  editingPeriods?: boolean
  onCancelEditPeriods?: () => void
  onSavedPeriods?: () => void
}

export default function Calendar(props: CalendarProps) {
  const {
    day, dayIndex, setDay, history, logPeriod, showEstimates,
    editingPeriods = false, onCancelEditPeriods, onSavedPeriods,
  } = props
  const [month, change] = useState<string>(day.slice(0, 7))
  const [draft, setDraft] = useState<Set<string>>(() => periodsToDaySet(history.periods))
  const [draftObs, setDraftObs] = useState<Observation[]>(() => history.observations ?? [])
  const [activeEditDay, setActiveEditDay] = useState<string | null>(null)
  const [lastAutoSpan, setLastAutoSpan] = useState<AutoSpan | null>(null)
  const [error, setError] = useState('')
  const typicalPeriodDays = history.summary?.average_duration_days
    ? Math.max(1, Math.round(history.summary.average_duration_days))
    : 5

  useEffect(() => {
    if (editingPeriods) {
      setDraft(periodsToDaySet(history.periods))
      setDraftObs(history.observations ?? [])
      setActiveEditDay(null)
      setLastAutoSpan(null)
      setError('')
    }
  }, [editingPeriods, history.periods, history.observations])

  const kindTone = useMemo(() => {
    const map = new Map<string, string>()
    for (const cat of history.catalog ?? []) {
      const tone = toneForCategory(cat.id)
      for (const item of cat.items) map.set(item.kind, tone)
    }
    return map
  }, [history.catalog])

  const first = month + '-01'
  const start = offsetDay(first, -((new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7))
  const end = shiftMonth(month, 1) + '-01'
  const period = dayIndex.get(day)?.period
  const count = daysBetween(start, end)

  const projected = useMemo(() => {
    if (editingPeriods || !showEstimates) return null
    return computeProjectedContinuationDays(
      history.periods, history.summary, history.date,
      { onlyRecent: true, showNextPeriod: true },
    ).days
  }, [editingPeriods, showEstimates, history.periods, history.summary, history.date])

  const { fertileDays, ovulationDays } = useMemo(() => {
    const fertile = new Set<string>()
    const ovulation = new Set<string>()
    if (editingPeriods || !showEstimates || !history.periods.length) {
      return { fertileDays: fertile, ovulationDays: ovulation }
    }
    const addWindow = (win: ReturnType<typeof getCycleFertileWindow>) => {
      if (!win) return
      ovulation.add(win.ovulationDay)
      const span = daysBetween(win.fertileStart, win.fertileEnd)
      for (let i = 0; i <= span; i++) fertile.add(offsetDay(win.fertileStart, i))
    }
    // Completed cycles
    for (let i = 1; i < history.periods.length; i++) {
      const cycleStart = history.periods[i].start
      const nextStart = history.periods[i - 1].start
      addWindow(getCycleFertileWindow(cycleStart, daysBetween(cycleStart, nextStart)))
    }
    // Current & next estimated cycles
    const est = computeCycleEstimates(history.periods, history.date)
    if (est) {
      addWindow(getCycleFertileWindow(history.periods[0].start, est.typicalLength))
      if (est.nextPeriodStart) {
        addWindow(getCycleFertileWindow(est.nextPeriodStart, est.typicalLength))
      }
    }
    return { fertileDays: fertile, ovulationDays: ovulation }
  }, [editingPeriods, showEstimates, history.periods, history.date])

  function move(amount: number) {
    const target = shiftMonth(month, amount)
    change(target)
    if (editingPeriods) return
    if (target > history.date.slice(0, 7)) setDay(history.date)
    else {
      const last = offsetDay(shiftMonth(target, 1) + '-01', -1)
      const candidate = target + day.slice(7)
      setDay(candidate > history.date ? history.date : candidate > last ? last : candidate)
    }
  }

  function togglePeriodDay(date: string) {
    if (date > history.date) return
    setError('')
    setDraft(prev => {
      const next = new Set(prev)
      if (next.has(date)) {
        next.delete(date)
        setLastAutoSpan(null)
        setActiveEditDay(curr => (curr === date ? null : curr))
        return next
      }
      setActiveEditDay(date)
      const touchesNeighbor = next.has(offsetDay(date, -1)) || next.has(offsetDay(date, 1))
      if (touchesNeighbor) {
        next.add(date)
        setLastAutoSpan(null)
        return next
      }
      // Fresh period tap: pre-select typical period length (up to today, stopping before existing marks)
      const added: string[] = []
      for (let i = 0; i < typicalPeriodDays; i++) {
        const candidate = offsetDay(date, i)
        if (candidate > history.date) break
        if (i > 0 && next.has(candidate)) break
        next.add(candidate)
        added.push(candidate)
      }
      setLastAutoSpan(added.length > 1 ? { start: added[0], end: added[added.length - 1], days: added } : null)
      return next
    })
  }

  function toggleFlowForActiveDay(kind: string) {
    if (!activeEditDay || activeEditDay > history.date) return
    setError('')
    setDraftObs(prev => {
      const exists = prev.some(o => o.day === activeEditDay && o.kind === kind)
      const filtered = prev.filter(o => {
        if (o.day !== activeEditDay) return true
        if (!exists && FLOW_INTENSITY.has(kind) && FLOW_INTENSITY.has(o.kind)) return false
        return o.kind !== kind
      })
      if (!exists) filtered.push({ day: activeEditDay, kind })
      return filtered
    })
  }

  function keepStartOnly() {
    if (!lastAutoSpan) return
    setDraft(prev => {
      const next = new Set(prev)
      for (let i = 1; i < lastAutoSpan.days.length; i++) next.delete(lastAutoSpan.days[i])
      return next
    })
    setLastAutoSpan(null)
  }

  // Detect short gaps (2-10 days apart) between marked period days so tapping e.g. Dec 16 & Dec 21
  // offers a one-tap "Fill Dec 16 – Dec 21" helper instead of silently creating a 5-day cycle.
  const draftPeriods = editingPeriods ? daysSetToPeriods(draft) : []
  let closeGap: CloseGap | null = null
  for (let i = 0; i < draftPeriods.length - 1; i++) {
    const newer = draftPeriods[i]
    const older = draftPeriods[i + 1]
    const olderEnd = older.end ?? older.start
    const gapDays = daysBetween(olderEnd, newer.start)
    if (gapDays > 1 && gapDays <= 10) {
      closeGap = { from: olderEnd, to: newer.start, spanStart: older.start, spanEnd: newer.end ?? newer.start, gapDays }
      break
    }
  }

  function fillCloseGap() {
    if (!closeGap) return
    const gap = closeGap
    setDraft(prev => {
      const next = new Set(prev)
      const total = daysBetween(gap.from, gap.to)
      for (let i = 1; i < total; i++) {
        const candidate = offsetDay(gap.from, i)
        if (candidate <= history.date) next.add(candidate)
      }
      return next
    })
  }

  function commitPeriods() {
    try {
      save(history, daysSetToPeriods(draft), draftObs)
      setError('')
      onSavedPeriods?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const showFlowRow = Boolean(
    editingPeriods && activeEditDay && activeEditDay <= history.date && draft.has(activeEditDay),
  )
  const dayPeriod = history.periods.find(p => p.start <= day)
  const selectedCycleDay = dayPeriod ? daysBetween(dayPeriod.start, day) + 1 : null
  const dayEntries = dayIndex.get(day)?.observations ?? []
  const dayNote = history.notes?.[day]

  return <>
    <div className="page-heading">
      <h1>{editingPeriods ? 'Log period' : 'Calendar'}</h1>
      {editingPeriods
        ? <span>Tap days to mark or unmark your period</span>
        : (
          <div className="cal-head-actions">
            <button className="btn-outline" onClick={() => { change(history.date.slice(0, 7)); setDay(history.date) }}>Today</button>
            <button className="cal-period-icon-btn" aria-label="Log period dates" title="Log period dates" onClick={logPeriod}>
              <Droplet size={18} fill="currentColor" />
            </button>
          </div>
        )}
    </div>
    <div className={editingPeriods ? 'month-layout editing-periods' : 'dashboard month-layout'}>
      <section className="card month">
        <div className="section-title">
          <h2 aria-live="polite">{formatDay(first, { month: 'long', year: 'numeric' })}</h2>
          <button aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft /></button>
          <button aria-label="Next month" disabled={editingPeriods && shiftMonth(month, 1) > history.date.slice(0, 7)}
            onClick={() => move(1)}><ChevronRight /></button>
        </div>
        <div className="month-grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <small key={d}>{d}</small>)}
          {Array.from({ length: count }, (_, i) => {
            const date = offsetDay(start, i)
            if (date < first) return <span key={i} />
            if (editingPeriods) {
              const checked = draft.has(date)
              const isActiveEdit = activeEditDay === date
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={formatDay(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) + (checked ? ', period day selected' : '')}
                  aria-pressed={checked}
                  aria-current={date === history.date ? 'date' : undefined}
                  disabled={date > history.date}
                  className={
                    'cal-cell edit-toggle' +
                    (checked ? ' recorded' : '') +
                    (isActiveEdit ? ' active-edit' : '')
                  }
                  onClick={() => togglePeriodDay(date)}
                >
                  <span className="cal-num">{Number(date.slice(-2))}</span>
                  {checked && <em className="period-check" aria-hidden="true"><Check size={10} strokeWidth={3} /></em>}
                </button>
              )
            }

            const state = getDayState(dayIndex, date)
            const isRecorded = Boolean(state.period)
            const isProjected = !isRecorded && Boolean(projected?.has(date))
            const isFertile = !isRecorded && !isProjected && fertileDays.has(date)
            const isOvulation = !isRecorded && !isProjected && ovulationDays.has(date)
            const hasNote = Boolean(history.notes?.[date])
            const dots = state.observations.slice(0, 4).map(o => kindTone.get(o.kind) ?? 'dot-teal')
            if (hasNote && dots.length < 4) dots.push('dot-teal')

            const ariaLabel =
              formatDay(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) +
              (isRecorded ? ', period' : '') +
              (isProjected ? ', estimated period' : '') +
              (isOvulation ? ', estimated ovulation' : isFertile ? ', estimated fertile window' : '') +
              (dots.length ? ', daily log' : '')

            return (
              <button
                key={i}
                type="button"
                aria-label={ariaLabel}
                aria-pressed={date === day}
                aria-current={date === history.date ? 'date' : undefined}
                disabled={date > history.date}
                className={
                  'cal-cell' +
                  (isRecorded ? ' recorded' : '') +
                  (isProjected ? ' projected' : '') +
                  (isFertile ? ' fertile' : '') +
                  (isOvulation ? ' ovulation' : '')
                }
                onClick={() => setDay(date)}
              >
                {isOvulation && <em className="cal-ovulation-dot" aria-hidden="true" />}
                <span className="cal-num">{Number(date.slice(-2))}</span>
                <span className="cal-dots" aria-hidden="true">
                  {dots.map((tone, idx) => <i key={idx} className={'cal-dot ' + tone} />)}
                </span>
              </button>
            )
          })}
        </div>
        {editingPeriods ? (
          <>
            {lastAutoSpan && (
              <div className="span-helper" role="status">
                <span>
                  Pre-selected <strong>{formatDay(lastAutoSpan.start)} – {formatDay(lastAutoSpan.end)}</strong> ({lastAutoSpan.days.length} days). Tap any day to adjust.
                </span>
                <button type="button" className="btn-outline" onClick={keepStartOnly}>
                  Start date only
                </button>
              </div>
            )}
            {closeGap && (
              <div className="gap-helper" role="status">
                <span>
                  <strong>{formatDay(closeGap.from)}</strong> and <strong>{formatDay(closeGap.to)}</strong> are {closeGap.gapDays} days apart — usually one period, not two cycles.
                </span>
                <button type="button" className="primary-subtle" onClick={fillCloseGap}>
                  Fill {formatDay(closeGap.spanStart)} – {formatDay(closeGap.spanEnd)}
                </button>
              </div>
            )}
            {showFlowRow && activeEditDay && (
              <div className="edit-flow-card" role="group" aria-label={`Period flow for ${formatDay(activeEditDay)}`}>
                <div className="edit-flow-head">
                  <strong>Period flow</strong>
                  <small>{formatDay(activeEditDay, { weekday: 'short', month: 'short', day: 'numeric' })}</small>
                </div>
                <div className="edit-flow-grid">
                  {FLOW_TILES.map(tile => {
                    const active = draftObs.some(o => o.day === activeEditDay && o.kind === tile.kind)
                    const Icon = tile.icon
                    return (
                      <button
                        key={tile.kind}
                        type="button"
                        aria-pressed={active}
                        className={'edit-flow-tile' + (active ? ' active' : '')}
                        onClick={() => toggleFlowForActiveDay(tile.kind)}
                      >
                        <span className="edit-flow-icon" aria-hidden="true">
                          <Icon size={17} />
                          {active && <span className="edit-flow-check"><Check size={10} strokeWidth={3} /></span>}
                        </span>
                        <span>{tile.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            {error && <p role="alert" className="panel-error">{error}</p>}
            <div className="calendar-edit-bar logging-actions">
              <button type="button" className="btn-outline" onClick={onCancelEditPeriods}>Cancel</button>
              <button type="button" className="primary" onClick={commitPeriods}>Save</button>
            </div>
          </>
        ) : (
          <>
            <div className="cal-legend">
              <span className="cal-legend-item"><i className="cal-swatch swatch-period" />Period</span>
              {showEstimates && (
                <>
                  <span className="cal-legend-item"><i className="cal-swatch swatch-est-period" />Est. period</span>
                  <span className="cal-legend-item"><i className="cal-swatch swatch-fertile" />Est. fertile</span>
                  <span className="cal-legend-item"><i className="cal-swatch swatch-ovulation" />Est. ovulation</span>
                </>
              )}
            </div>
            {showEstimates && <small>Calendar estimates are not for contraception.</small>}
          </>
        )}
      </section>
      {!editingPeriods && (day.startsWith(month) ? <div className="view-stack">
        <section className="card day-drawer">
          <div className="day-drawer-head">
            <h2>Tracked on {formatDay(day, { month: 'short', day: 'numeric' })}</h2>
            {selectedCycleDay && <small>Cycle day {selectedCycleDay}</small>}
          </div>
          {!dayEntries.length && !dayNote && !period && (
            <small className="empty-day-note">No experiences tracked yet.</small>
          )}
          {period && (
            <div className="logged-tags">
              <span className="tag-period">Period day</span>
            </div>
          )}
          <div className="day-action-btns logging-actions">
            <button className="primary" onClick={() => props.logDay('all')}>
              {dayEntries.length || dayNote ? 'Edit daily log' : 'Track'}
            </button>
            <button className="btn-outline" onClick={logPeriod}>
              {!period && <Plus size={16} />}{period ? 'Edit period' : 'Log period'}
            </button>
          </div>
        </section>
        <DailyLog {...props} onlyLogged />
      </div> : <section className="card welcome">
        <h2>Future dates</h2>
        <p>Choose today or a past date to log your period or symptoms.</p>
        <button className="primary" onClick={() => { change(history.date.slice(0, 7)); setDay(history.date) }}>Back to today</button>
      </section>)}
    </div>
  </>
}
