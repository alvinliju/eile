import { useMemo } from 'react'
import { Activity, CheckCircle2, Droplet, Lock, Plus, Sparkles, Zap } from 'lucide-react'
import CycleOverview from './CycleOverview.jsx'
import { daysBetween, periodOn } from './dates.js'
import { formatObservation } from './catalog.js'
import {
  computeCurrentPhase,
  computeCycleEstimates,
  computeProjectedContinuationDays,
  computeUnlockProgress,
  getCycleFertileWindow,
  getDayState,
  getOpenPeriodNudge,
} from './dayIndex.js'

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

function addDays(isoDay, offset) {
  const d = new Date(isoDay + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

function formatShort(isoDay) {
  return new Date(isoDay + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function pointOnCircle(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const start = pointOnCircle(cx, cy, r, startDeg)
  const end = pointOnCircle(cx, cy, r, endDeg)
  const largeArc = endDeg - startDeg > 180 ? 1 : 0
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

export default function TodayView({
  history,
  dayIndex,
  showEstimates = true,
  onSelectDay,
  onOpenPeriodCalendar,
  onOpenCheckIn,
  onOpenCycleHistory,
  onQuickEndPeriod,
  onOpenInsights,
  quickBusy = false,
}) {
  const { periods, summary, date } = history
  const todayState = getDayState(dayIndex, date)
  const activePeriod = periodOn(periods, date)
  const nudge = useMemo(() => getOpenPeriodNudge(periods, date), [periods, date])
  const unlocks = useMemo(() => computeUnlockProgress(periods), [periods])
  const projected = useMemo(
    () => computeProjectedContinuationDays(periods, summary, date, { onlyRecent: true }),
    [periods, summary, date],
  )
  const estimates = useMemo(
    () => (showEstimates ? computeCycleEstimates(periods, date) : null),
    [showEstimates, periods, date],
  )
  const phase = useMemo(
    () => computeCurrentPhase(periods, todayState.observations, date, showEstimates),
    [periods, todayState.observations, date, showEstimates],
  )

  // 7-day strip centered on today (3 days before, today, 3 days after)
  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDays(date, i - 3)
      const d = new Date(iso + 'T00:00:00Z')
      const state = getDayState(dayIndex, iso)
      const isOvulation = Boolean(estimates && iso === estimates.ovulationDay)
      const isFertile = Boolean(
        estimates &&
          !state.period &&
          estimates.fertileStart &&
          iso >= estimates.fertileStart &&
          iso <= estimates.fertileEnd,
      )
      return {
        iso,
        num: d.getUTCDate(),
        letter: DAY_LETTERS[d.getUTCDay()],
        isToday: iso === date,
        isFuture: iso > date,
        logged: state.period !== null,
        projected: state.period === null && projected.days.has(iso),
        isOvulation,
        isFertile,
        hasObs: state.observations.length > 0,
      }
    })
  }, [date, dayIndex, projected, estimates])

  const cycleDay = periods.length ? daysBetween(periods[0].start, date) + 1 : null
  const periodDay = activePeriod ? daysBetween(activePeriod.start, date) + 1 : null

  let heroEyebrow = 'Today'
  let heroTitle = 'Ready when you are'
  let heroSubtitle = 'Log your last period start to begin tracking your cycle.'
  let heroTone = ''

  if (activePeriod) {
    heroEyebrow = 'Recorded period'
    heroTitle = `Period · Day ${periodDay}`
    heroSubtitle = activePeriod.end
      ? `Logged ${formatShort(activePeriod.start)} – ${formatShort(activePeriod.end)}`
      : `Started ${formatShort(activePeriod.start)} · end date open`
  } else if (estimates && estimates.daysUntilOvulation === 0) {
    heroEyebrow = 'Calendar estimate · not contraception'
    heroTitle = 'Plausible ovulation today'
    heroSubtitle = `Cycle day ${cycleDay} · fertile window ${formatShort(estimates.fertileStart)} – ${formatShort(estimates.fertileEnd)}`
    heroTone = 'teal'
  } else if (estimates && estimates.daysUntilOvulation === 1) {
    heroEyebrow = 'Calendar estimate · not contraception'
    heroTitle = 'Plausible ovulation tomorrow'
    heroSubtitle = `Cycle day ${cycleDay} · fertile window ${formatShort(estimates.fertileStart)} – ${formatShort(estimates.fertileEnd)}`
    heroTone = 'teal'
  } else if (estimates && estimates.inFertileWindow) {
    heroEyebrow = 'Calendar estimate · not contraception'
    heroTitle = 'Plausible fertile window'
    heroSubtitle = `Cycle day ${cycleDay} · ovulation est. ${formatShort(estimates.ovulationDay)}`
    heroTone = 'teal'
  } else if (estimates && estimates.daysUntilNextPeriod >= 0) {
    heroEyebrow = estimates.isPersonal ? 'Calendar estimate' : '28-day calendar guide'
    heroTitle =
      estimates.daysUntilNextPeriod === 0
        ? 'Period expected today'
        : `Next period in ${estimates.daysUntilNextPeriod} ${estimates.daysUntilNextPeriod === 1 ? 'day' : 'days'}`
    heroSubtitle = `Est. ${formatShort(estimates.nextPeriodStart)} · Cycle day ${cycleDay} · not for contraception`
  } else if (cycleDay != null) {
    heroEyebrow = 'Current cycle'
    heroTitle = `Cycle day ${cycleDay}`
    heroSubtitle = summary.recent_gaps_days.length
      ? `Last start ${formatShort(periods[0].start)} · recent gaps ${summary.recent_gaps_days.slice(0, 3).join(', ')}d`
      : `Last start ${formatShort(periods[0].start)} · log more starts to see cycle gaps`
  }

  const wheel = useMemo(() => {
    const total = Math.max(21, phase.typicalLength || 28)
    const degPerDay = 360 / total
    const gap = 10
    const bleedDays = activePeriod
      ? Math.max(1, periodDay ?? 1)
      : periods[0]?.end
        ? daysBetween(periods[0].start, periods[0].end) + 1
        : Math.min(5, total)

    const pStart = gap / 2
    const pEnd = Math.min(130, pStart + Math.max(22, bleedDays * degPerDay - gap))

    const fertile =
      showEstimates && periods.length > 0 ? getCycleFertileWindow(periods[0].start, total) : null
    const fStart = fertile ? Math.max(pEnd + gap + 12, fertile.fertileStartIdx * degPerDay + gap / 2) : null
    const fEnd = fertile ? Math.min(360 - gap / 2 - 18, (fertile.fertileEndIdx + 1) * degPerDay - gap / 2) : null
    const ovPoint = fertile && fStart != null && fEnd != null
      ? pointOnCircle(150, 150, 114, Math.min(fEnd - 6, Math.max(fStart + 6, (fertile.ovulationIdx + 0.5) * degPerDay)))
      : null

    const neutralArcs = []
    if (periods.length === 0) {
      neutralArcs.push(describeArc(150, 150, 114, 4, 356))
    } else if (fStart != null && fEnd != null) {
      if (fStart - pEnd > gap * 2 + 4) {
        neutralArcs.push(describeArc(150, 150, 114, pEnd + gap, fStart - gap))
      }
      if (360 - gap / 2 - fEnd > gap + 4) {
        neutralArcs.push(describeArc(150, 150, 114, fEnd + gap, 360 - gap / 2))
      }
    } else if (360 - gap / 2 - pEnd > gap + 4) {
      neutralArcs.push(describeArc(150, 150, 114, pEnd + gap, 360 - gap / 2))
    }

    const todayAngle =
      phase.cycleDay != null ? ((Math.min(phase.cycleDay, total) - 0.5) / total) * 360 : 0
    const todayPoint = phase.cycleDay != null ? pointOnCircle(150, 150, 114, todayAngle) : null

    const ticks = Array.from({ length: Math.min(total, 28) }, (_, i) =>
      pointOnCircle(150, 150, 96, (i / Math.min(total, 28)) * 360),
    )

    return {
      periodArc: periods.length > 0 ? describeArc(150, 150, 114, pStart, pEnd) : null,
      fertileArc: fStart != null && fEnd != null ? describeArc(150, 150, 114, fStart, fEnd) : null,
      neutralArcs,
      ovPoint,
      todayPoint,
      ticks,
    }
  }, [phase.typicalLength, phase.cycleDay, activePeriod, periodDay, periods, showEstimates])

  return (
    <div className="today-hub">
      {/* 7-day week strip */}
      <section className="week-strip" aria-label="This week">
        {weekDays.map(day => (
          <button
            key={day.iso}
            type="button"
            disabled={day.isFuture}
            aria-current={day.isToday ? 'date' : undefined}
            aria-label={
              day.iso +
              (day.logged ? ', period' : '') +
              (day.projected ? ', estimated continuation, not saved' : '') +
              (day.isOvulation ? ', plausible ovulation estimate' : day.isFertile ? ', plausible fertile window estimate' : '') +
              (day.hasObs ? ', observation' : '')
            }
            className={[
              'week-day',
              day.isToday ? 'is-today' : '',
              day.logged ? 'is-logged' : '',
              day.projected ? 'is-projected' : '',
              day.isOvulation ? 'is-ovulation' : day.isFertile ? 'is-fertile' : '',
            ].filter(Boolean).join(' ')}
            onClick={() => onSelectDay(day.iso)}
          >
            <span className="week-letter">{day.isToday ? 'TODAY' : day.letter}</span>
            <span className="week-num">{day.num}</span>
            <i className={day.hasObs ? 'obs-dot' : 'obs-dot empty'} aria-hidden="true" />
          </button>
        ))}
      </section>

      {/* Open period 1-tap check-in nudge */}
      {nudge && (
        <aside className="nudge-bar" aria-label="Open period check-in">
          <span>
            Period started <strong>{formatShort(nudge.period.start)}</strong> ({nudge.daysSinceStart} days ago) — did it end?
          </span>
          <div className="nudge-actions">
            <button
              type="button"
              className="primary-subtle"
              disabled={quickBusy}
              onClick={() => onQuickEndPeriod(nudge.period)}
            >
              Ended today
            </button>
            <button
              type="button"
              disabled={quickBusy}
              onClick={onOpenPeriodCalendar}
            >
              Edit dates
            </button>
          </div>
        </aside>
      )}

      {/* Clue-inspired detached segmented Cycle Wheel */}
      <section className={`hero-card phase-${phase.tone}`} aria-label="Cycle wheel, phase, and energy">
        <div className="cycle-wheel-wrap">
          <svg viewBox="0 0 300 300" className="cycle-wheel-svg" aria-hidden="true">
            {wheel.ticks.map((pt, i) => (
              <circle key={i} cx={pt.x} cy={pt.y} r="1.3" className="wheel-tick" />
            ))}

            {wheel.neutralArcs.map((d, i) => (
              <path key={i} d={d} className="wheel-arc-neutral" fill="none" />
            ))}

            {wheel.periodArc && (
              <path d={wheel.periodArc} className="wheel-arc-period" fill="none" />
            )}

            {wheel.fertileArc && (
              <path d={wheel.fertileArc} className="wheel-arc-fertile" fill="none" />
            )}

            {wheel.ovPoint && (
              <g>
                <circle cx={wheel.ovPoint.x} cy={wheel.ovPoint.y} r="5.5" className="wheel-ov-outer" />
                <circle cx={wheel.ovPoint.x} cy={wheel.ovPoint.y} r="2.2" className="wheel-ov-inner" />
              </g>
            )}

            {wheel.todayPoint && (
              <g className="wheel-today-marker">
                <circle cx={wheel.todayPoint.x} cy={wheel.todayPoint.y} r="17" className="wheel-day-circle" />
                <text x={wheel.todayPoint.x} y={wheel.todayPoint.y - 3} textAnchor="middle" className="wheel-day-kicker">
                  DAY
                </text>
                <text x={wheel.todayPoint.x} y={wheel.todayPoint.y + 9} textAnchor="middle" className="wheel-day-num">
                  {phase.cycleDay}
                </text>
              </g>
            )}
          </svg>

          <div className="wheel-core">
            <span className="phase-day-label">Today, {formatShort(date)}</span>
            <h2 className="wheel-headline">
              {activePeriod
                ? `Period · Day ${periodDay}`
                : estimates && estimates.daysUntilOvulation === 0
                  ? 'Ovulation today'
                  : estimates && estimates.daysUntilOvulation === 1
                    ? 'Ovulation tomorrow'
                    : estimates && estimates.inFertileWindow
                      ? 'Fertile window'
                      : estimates && estimates.daysUntilNextPeriod > 0
                        ? `${estimates.daysUntilNextPeriod} ${estimates.daysUntilNextPeriod === 1 ? 'day' : 'days'} left`
                        : estimates && estimates.daysUntilNextPeriod === 0
                          ? 'Period today'
                          : phase.cycleDay != null
                            ? `Cycle day ${phase.cycleDay}`
                            : 'Start tracking'}
            </h2>
            <span className="wheel-phase-name">{phase.name}</span>
          </div>
        </div>

        <div className="wheel-meta-pills">
          <span className="phase-energy-pill">
            <Zap size={13} />
            <span>{phase.energy}</span>
          </span>
          {phase.bbt != null && (
            <span className="phase-bbt-pill">{phase.bbt} °C</span>
          )}
        </div>

        <div className="wheel-legend">
          <span><i className="cycle-dot bleed" /> Period</span>
          {showEstimates && estimates?.fertileStart && (
            <span>
              <i className="cycle-dot ovulation" /> Fertile {formatShort(estimates.fertileStart)}–{formatShort(estimates.fertileEnd)}
            </span>
          )}
          {showEstimates && estimates?.nextPeriodStart && (
            <span>
              Next est. <strong>{formatShort(estimates.nextPeriodStart)}</strong>
            </span>
          )}
        </div>

        {showEstimates && periods.length > 0 && (
          <small className="wheel-disclaimer">Calendar estimates · not for contraception</small>
        )}

        <div className="quick-actions" role="group" aria-label="Quick actions">
          <button type="button" className="quick-btn" onClick={onOpenPeriodCalendar}>
            <span className="quick-circle primary">
              <Droplet size={20} />
            </span>
            <span>Log period</span>
          </button>

          <button type="button" className="quick-btn" onClick={() => onSelectDay(date)}>
            <span className="quick-circle">
              <Plus size={20} />
            </span>
            <span>Symptoms</span>
          </button>

          <button type="button" className="quick-btn" onClick={onOpenCheckIn}>
            <span className="quick-circle">
              <Sparkles size={19} />
            </span>
            <span>Check-in</span>
          </button>

          <button type="button" className="quick-btn" onClick={onOpenInsights}>
            <span className="quick-circle">
              <Activity size={20} />
            </span>
            <span>Insights</span>
          </button>
        </div>
      </section>

      {/* Daily summary cards */}
      <section className="daily-section" aria-label="Today summary">
        <div className="daily-head">
          <h3>My daily summary · Today</h3>
          <small>{formatShort(date)}</small>
        </div>

        <div className="daily-grid">
          <button type="button" className="daily-card" onClick={() => onSelectDay(date)}>
            <span className="daily-card-label">Logged today</span>
            {todayState.period || todayState.observations.length > 0 ? (
              <div className="daily-card-tags">
                {todayState.period && <span className="tag-period">Period</span>}
                {todayState.observations.map(o => (
                  <span key={o.kind} className="tag-obs">
                    {formatObservation(o)}
                  </span>
                ))}
              </div>
            ) : (
              <strong className="daily-card-empty">Nothing logged yet</strong>
            )}
            <small>Tap to log symptoms or check-in →</small>
          </button>

          <button type="button" className="daily-card" onClick={onOpenInsights}>
            <span className="daily-card-label">Cycle baseline</span>
            <strong className="daily-card-metric">
              {summary.recent_gaps_days.length
                ? `${summary.recent_gaps_days[0]}d last gap`
                : `${Math.min(unlocks.startsCount, unlocks.startsTarget)} / ${unlocks.startsTarget} starts`}
            </strong>
            <small className="daily-card-status">
              {unlocks.rhythmUnlocked ? <CheckCircle2 size={12} /> : <Lock size={12} />}
              {unlocks.rhythmUnlocked
                ? 'Rhythm baseline active'
                : 'Log 4 starts to unlock rhythm'}
            </small>
          </button>

          <button type="button" className="daily-card" onClick={onOpenInsights}>
            <span className="daily-card-label">Period duration</span>
            <strong className="daily-card-metric">
              {summary.duration_sample_size
                ? `${summary.average_duration_days} days avg`
                : `${Math.min(unlocks.completedCount, unlocks.completedTarget)} / ${unlocks.completedTarget} ends`}
            </strong>
            <small>
              {summary.duration_sample_size
                ? `From ${summary.duration_sample_size} completed ${summary.duration_sample_size === 1 ? 'period' : 'periods'}`
                : 'Add end dates to measure length'}
            </small>
          </button>
        </div>
      </section>

      <CycleOverview
        history={history}
        showEstimates={showEstimates}
        onOpenCycleHistory={onOpenCycleHistory}
      />
    </div>
  )
}
