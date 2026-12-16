import { useMemo, useState } from 'react'
import { Check, CheckCircle2, ChevronRight, ClipboardCopy, Lock, Thermometer } from 'lucide-react'
import SegmentedControl from './ui/SegmentedControl.jsx'
import { formatObservation } from './catalog.js'
import { daysBetween } from './dates.js'
import {
  computeFineGrainedInsights,
  computeUnlockProgress,
  getCycleFertileWindow,
} from './dayIndex.js'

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

function buildAllCycles(periods = [], today) {
  return periods.map((period, idx) => {
    const nextNewer = idx > 0 ? periods[idx - 1] : null
    const durationDays = period.end ? daysBetween(period.start, period.end) + 1 : 1
    const cycleLengthDays = nextNewer
      ? daysBetween(period.start, nextNewer.start)
      : daysBetween(period.start, today) + 1
    const cycleEnd = nextNewer ? addDays(nextNewer.start, -1) : today
    return {
      start: period.start,
      end: period.end ?? null,
      hasKnownEnd: period.end != null,
      durationDays,
      cycleLengthDays: Math.max(durationDays, cycleLengthDays),
      cycleEnd,
      year: period.start.slice(0, 4),
      isCurrent: idx === 0,
    }
  })
}

function DetailedCycleTrendChart({ cycles, medianCycle }) {
  const points = cycles
    .filter(c => !c.isCurrent)
    .slice(0, 12)
    .reverse()
    .map(c => ({
      start: c.start,
      days: c.cycleLengthDays,
      outside: c.cycleLengthDays < 21 || c.cycleLengthDays > 35,
    }))

  if (points.length < 2) {
    return (
      <p className="empty-note">
        Log at least 3 period starts to plot your multi-cycle length trend.
      </p>
    )
  }

  const width = 460
  const height = 168
  const padX = 38
  const padY = 24
  const plotW = width - padX * 2
  const plotH = height - padY * 2

  const minVal = Math.min(18, ...points.map(p => p.days)) - 2
  const maxVal = Math.max(38, ...points.map(p => p.days)) + 2
  const yFor = val => padY + ((maxVal - val) / (maxVal - minVal)) * plotH
  const xFor = idx => padX + (idx / (points.length - 1)) * plotW

  const bandTop = yFor(35)
  const bandBottom = yFor(21)
  const medY = medianCycle != null ? yFor(medianCycle) : null
  const coords = points.map((p, i) => ({ ...p, x: xFor(i), y: yFor(p.days) }))
  const pathD = coords.map((c, i) => (i === 0 ? `M ${c.x} ${c.y}` : `L ${c.x} ${c.y}`)).join(' ')

  return (
    <div className="trend-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="trend-svg"
        role="img"
        aria-label={`Cycle length trend across ${points.length} cycles`}
      >
        <rect
          x={padX}
          y={bandTop}
          width={plotW}
          height={Math.max(1, bandBottom - bandTop)}
          className="trend-band"
          rx="4"
        />
        <text x={width - padX + 4} y={bandTop + 4} className="trend-axis-label">35d</text>
        <text x={width - padX + 4} y={bandBottom + 3} className="trend-axis-label">21d</text>

        {medY != null && (
          <line x1={padX} y1={medY} x2={width - padX} y2={medY} className="bbt-avg-line" />
        )}

        <path d={pathD} className="trend-line" fill="none" />

        {coords.map(c => (
          <g key={c.start}>
            <circle cx={c.x} cy={c.y} r="4.5" className={c.outside ? 'trend-dot warn' : 'trend-dot'} />
            <text x={c.x} y={c.y - 9} textAnchor="middle" className={c.outside ? 'trend-val warn' : 'trend-val'}>
              {c.days}d
            </text>
            <text x={c.x} y={height - 4} textAnchor="middle" className="trend-date">
              {formatShort(c.start)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

function PeriodDurationChart({ cycles }) {
  const bars = cycles
    .filter(c => c.hasKnownEnd)
    .slice(0, 12)
    .reverse()

  if (bars.length === 0) {
    return (
      <p className="empty-note">
        Mark end dates in Log period to chart your bleeding duration across cycles.
      </p>
    )
  }

  const width = 460
  const height = 168
  const padX = 34
  const padY = 24
  const plotW = width - padX * 2
  const plotH = height - padY * 2
  const maxDays = Math.max(8, ...bars.map(b => b.durationDays))
  const yFor = d => padY + ((maxDays - d) / maxDays) * plotH

  const bandTop = yFor(7)
  const bandBottom = yFor(2)
  const slotW = plotW / bars.length
  const barW = Math.min(28, Math.max(10, slotW * 0.56))

  return (
    <div className="trend-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="trend-svg"
        role="img"
        aria-label={`Period duration across ${bars.length} periods`}
      >
        <rect
          x={padX}
          y={bandTop}
          width={plotW}
          height={Math.max(1, bandBottom - bandTop)}
          className="trend-band"
          rx="4"
        />
        <text x={width - padX + 4} y={bandTop + 4} className="trend-axis-label">7d</text>
        <text x={width - padX + 4} y={bandBottom + 3} className="trend-axis-label">2d</text>

        {bars.map((b, i) => {
          const cx = padX + slotW * i + slotW / 2
          const y = yFor(b.durationDays)
          const h = Math.max(4, padY + plotH - y)
          const outside = b.durationDays < 2 || b.durationDays > 7
          return (
            <g key={b.start}>
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={h}
                rx="4"
                className={outside ? 'dur-bar warn' : 'dur-bar'}
              />
              <text x={cx} y={y - 6} textAnchor="middle" className={outside ? 'trend-val warn' : 'trend-val'}>
                {b.durationDays}d
              </text>
              <text x={cx} y={height - 4} textAnchor="middle" className="trend-date">
                {formatShort(b.start)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function BbtChart({ series, avgBbt }) {
  if (series.length < 2) {
    return (
      <p className="empty-note">
        {series.length === 1
          ? `1 reading logged (${series[0].value} °C on ${formatShort(series[0].day)}). Log another morning reading to plot your temperature curve.`
          : 'Enable Basal temperature under Symptoms → Edit categories to chart waking temperatures.'}
      </p>
    )
  }

  const width = 460
  const height = 156
  const padX = 40
  const padY = 22
  const plotW = width - padX * 2
  const plotH = height - padY * 2

  const vals = series.map(s => s.value)
  const minVal = Math.floor((Math.min(...vals) - 0.15) * 10) / 10
  const maxVal = Math.ceil((Math.max(...vals) + 0.15) * 10) / 10
  const span = Math.max(0.4, maxVal - minVal)
  const yFor = v => padY + ((maxVal - v) / span) * plotH
  const xFor = idx => padX + (idx / (series.length - 1)) * plotW

  const coords = series.map((s, i) => ({ ...s, x: xFor(i), y: yFor(s.value) }))
  const pathD = coords.map((c, i) => (i === 0 ? `M ${c.x} ${c.y}` : `L ${c.x} ${c.y}`)).join(' ')
  const avgY = avgBbt != null ? yFor(avgBbt) : null

  return (
    <div className="trend-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="trend-svg"
        role="img"
        aria-label={`Basal body temperature across ${series.length} readings, average ${avgBbt} °C`}
      >
        {avgY != null && (
          <>
            <line x1={padX} y1={avgY} x2={width - padX} y2={avgY} className="bbt-avg-line" />
            <text x={width - padX + 4} y={avgY + 3} className="trend-axis-label">{avgBbt}°</text>
          </>
        )}
        <text x={4} y={padY + 4} className="trend-axis-label">{maxVal.toFixed(1)}°</text>
        <text x={4} y={height - padY + 3} className="trend-axis-label">{minVal.toFixed(1)}°</text>

        <path d={pathD} className="bbt-line" fill="none" />
        {coords.map(c => (
          <g key={c.day}>
            <circle cx={c.x} cy={c.y} r="4.5" className="bbt-dot" />
            <text x={c.x} y={height - 4} textAnchor="middle" className="trend-date">
              {formatShort(c.day)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

export default function HistoryView({
  history,
  showEstimates = true,
  onSelectDay,
  onOpenCycleHistory,
}) {
  const [historyScope, setHistoryScope] = useState('recent')
  const [copied, setCopied] = useState(false)
  const { periods, observations = [], summary, date } = history

  const allCycles = useMemo(() => buildAllCycles(periods, date), [periods, date])
  const fine = useMemo(
    () => computeFineGrainedInsights(periods, observations, date),
    [periods, observations, date],
  )

  const unlocks = useMemo(() => {
    if (summary.unlocks) {
      return {
        startsCount: summary.unlocks.starts_count,
        startsTarget: summary.unlocks.starts_target,
        rhythmUnlocked: summary.unlocks.starts_count >= summary.unlocks.starts_target,
        completedCount: summary.unlocks.completed_count,
        completedTarget: summary.unlocks.completed_target,
        durationUnlocked: summary.unlocks.completed_count >= summary.unlocks.completed_target,
      }
    }
    return computeUnlockProgress(periods)
  }, [summary.unlocks, periods])

  const visibleCycles = historyScope === 'recent' ? allCycles.slice(0, 6) : allCycles

  const groupedByYear = useMemo(() => {
    const groups = new Map()
    for (const row of visibleCycles) {
      if (!groups.has(row.year)) groups.set(row.year, [])
      groups.get(row.year).push(row)
    }
    return Array.from(groups.entries())
  }, [visibleCycles])

  const maxSymptomCount = useMemo(
    () => Math.max(1, ...fine.topSymptoms.map(s => s.count)),
    [fine.topSymptoms],
  )

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(fine.appointmentSummaryText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="view-stack">
      <div className="insights-toolbar">
        <div className="milestone-row">
          <span className={unlocks.rhythmUnlocked ? 'milestone unlocked' : 'milestone'}>
            {unlocks.rhythmUnlocked ? <CheckCircle2 size={13} /> : <Lock size={12} />}
            Starts {Math.min(unlocks.startsCount, unlocks.startsTarget)}/{unlocks.startsTarget}
          </span>
          <span className={unlocks.durationUnlocked ? 'milestone unlocked' : 'milestone'}>
            {unlocks.durationUnlocked ? <CheckCircle2 size={13} /> : <Lock size={12} />}
            End dates {Math.min(unlocks.completedCount, unlocks.completedTarget)}/{unlocks.completedTarget}
          </span>
        </div>

        <button type="button" className="btn-outline" onClick={handleCopySummary}>
          {copied ? <Check size={14} /> : <ClipboardCopy size={14} />}
          <span>{copied ? 'Copied summary' : 'Copy appointment summary'}</span>
        </button>
      </div>

      {/* 4 fine-grained KPI cards */}
      <section className="kpi-grid four" aria-label="Detailed cycle summary">
        <article className="kpi-card">
          <span className="kpi-label">Median cycle</span>
          <strong className="kpi-value">
            {fine.medianCycle != null ? `${fine.medianCycle} days` : '—'}
          </strong>
          <small>
            {fine.gapsCount
              ? `Range ${fine.minCycle}–${fine.maxCycle}d (${fine.gapsCount} ${fine.gapsCount === 1 ? 'cycle' : 'cycles'})`
              : 'Log 2 starts to compute'}
          </small>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Average period</span>
          <strong className="kpi-value">
            {fine.avgDuration != null ? `${fine.avgDuration} days` : '—'}
          </strong>
          <small>
            {fine.durationSampleSize
              ? `Across ${fine.durationSampleSize} ${fine.durationSampleSize === 1 ? 'period' : 'periods'}`
              : 'Add end dates to track'}
          </small>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Variation</span>
          <strong className="kpi-value">
            {fine.spread != null ? `${fine.spread}d spread` : '—'}
          </strong>
          <small>
            {fine.spread != null
              ? fine.spread <= 7
                ? 'Regular (≤7d variation)'
                : 'Variable (>7d variation)'
              : 'Needs 3 starts'}
          </small>
        </article>

        <article className="kpi-card">
          <span className="kpi-label">Logged data</span>
          <strong className="kpi-value">{periods.length} · {observations.length}</strong>
          <small>
            {periods.length} {periods.length === 1 ? 'period' : 'periods'} · {observations.length} symptoms
          </small>
        </article>
      </section>

      {/* Row 1 Graphs: Cycle Length Trend + Period Duration Bars */}
      <div className="overview-grid">
        <section className="card" aria-label="Cycle length trend">
          <div className="card-head">
            <div>
              <h2>Cycle length trend</h2>
              <small>Up to 12 cycles · dashed line is median, band is 21–35d</small>
            </div>
          </div>
          <DetailedCycleTrendChart cycles={allCycles} medianCycle={fine.medianCycle} />
        </section>

        <section className="card" aria-label="Period duration graph">
          <div className="card-head">
            <div>
              <h2>Period duration</h2>
              <small>Recorded bleeding days per cycle · shaded band is 2–7d</small>
            </div>
          </div>
          <PeriodDurationChart cycles={allCycles} />
        </section>
      </div>

      {/* Row 2 Graphs: Symptom Patterns + Basal Temperature Curve */}
      <div className="overview-grid">
        <section className="card" aria-label="Symptom patterns">
          <div className="card-head">
            <div>
              <h2>Symptom patterns</h2>
              <small>Most frequent observations & typical cycle day</small>
            </div>
          </div>

          {fine.topSymptoms.length > 0 ? (
            <div className="pattern-list">
              {fine.topSymptoms.map(item => {
                const pct = Math.max(12, Math.round((item.count / maxSymptomCount) * 100))
                return (
                  <div key={item.kind} className="pattern-row">
                    <div className="pattern-top">
                      <strong>{formatObservation({ kind: item.kind })}</strong>
                      <span className="pattern-meta">
                        {item.count}×{item.typicalDay ? ` · ${item.typicalDay}` : ''}
                      </span>
                    </div>
                    <div className="pattern-bar-track">
                      <span className="pattern-bar-fill" style={{ width: pct + '%' }} />
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="empty-note">Log symptoms or complete daily check-ins to surface patterns by cycle day.</p>
          )}
        </section>

        <section className="card" aria-label="Basal body temperature">
          <div className="card-head">
            <div className="storage-title">
              <Thermometer size={17} />
              <div>
                <h2>Basal temperature</h2>
                <small>
                  {fine.avgBbt != null
                    ? `Latest ${fine.recentBbt.length} readings · mean ${fine.avgBbt} °C`
                    : 'Resting waking temperature (°C)'}
                </small>
              </div>
            </div>
          </div>
          <BbtChart series={fine.recentBbt} avgBbt={fine.avgBbt} />
        </section>
      </div>

      {/* Full Cycle History with dot strips */}
      <section className="card" aria-label="Cycle history">
        <div className="card-head">
          <div>
            <h2>Cycle history</h2>
            <small>Click any cycle for full details and logged symptoms</small>
          </div>
          <div className="history-modal-bar">
            <div className="history-modal-legend">
              <i className="cycle-dot bleed" /> Period
              {showEstimates && (
                <>
                  <i className="cycle-dot fertile" /> Fertile (est.)
                  <i className="cycle-dot ovulation" /> Ovulation (est.)
                </>
              )}
            </div>
            <SegmentedControl
              label="Cycle history range"
              value={historyScope}
              onChange={setHistoryScope}
              options={[
                { value: 'recent', label: 'Last 6 cycles' },
                { value: 'all', label: 'All', count: allCycles.length },
              ]}
            />
          </div>
        </div>

        {groupedByYear.length > 0 ? (
          <div className="history-modal-stack">
            {groupedByYear.map(([year, rows]) => (
              <div key={year} className="year-group">
                <h3>{year}</h3>
                <div className="dot-history-list in-modal">
                  {rows.map(row => {
                    const shownTotal = Math.min(row.cycleLengthDays, 42)
                    const overflow = row.cycleLengthDays - shownTotal
                    const fertile =
                      showEstimates && !row.isCurrent
                        ? getCycleFertileWindow(row.start, row.cycleLengthDays)
                        : null
                    return (
                      <button
                        key={row.start}
                        type="button"
                        className="dot-history-row"
                        onClick={() =>
                          onOpenCycleHistory ? onOpenCycleHistory(row.start) : onSelectDay(row.start)
                        }
                      >
                        <div className="dot-history-top">
                          <div>
                            <strong>
                              {row.isCurrent
                                ? `Current cycle: ${row.cycleLengthDays} ${row.cycleLengthDays === 1 ? 'day' : 'days'}`
                                : `${row.cycleLengthDays} days`}
                            </strong>
                            <small>
                              {row.isCurrent
                                ? `Started ${formatShort(row.start)}`
                                : `${formatShort(row.start)} – ${formatShort(row.cycleEnd)}`}
                            </small>
                          </div>
                          <ChevronRight size={16} className="row-chevron" />
                        </div>

                        <div className="dot-strip" aria-hidden="true">
                          {Array.from({ length: shownTotal }, (_, i) => {
                            let cls = 'cycle-dot'
                            if (i < row.durationDays) cls = 'cycle-dot bleed'
                            else if (fertile && i === fertile.ovulationIdx) cls = 'cycle-dot ovulation'
                            else if (fertile && i >= fertile.fertileStartIdx && i <= fertile.fertileEndIdx) cls = 'cycle-dot fertile'
                            return <i key={i} className={cls} />
                          })}
                          {overflow > 0 && <span className="dot-overflow">+{overflow}d</span>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="empty-note">No cycles logged yet. Use Log period to add your first cycle.</p>
        )}
      </section>
    </div>
  )
}
