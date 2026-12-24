import { useMemo } from 'react'
import { AlertTriangle, CheckCircle2, ChevronRight } from 'lucide-react'
import { computeCycleInsights, getCycleFertileWindow } from './dayIndex'
import type { HistoryState } from './types'

interface TrendPoint {
  start: string
  days: number
  outside: boolean
}

interface StatusBadgeProps {
  status?: string | null
  typicalLabel?: string
  outsideLabel?: string
}

export interface CycleOverviewProps {
  history: HistoryState
  showEstimates?: boolean
  onOpenCycleHistory: (start: string | null) => void
}

function formatShort(isoDay: string): string {
  return new Date(isoDay + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function StatusBadge({
  status,
  typicalLabel = 'Typical',
  outsideLabel = 'Outside range',
}: StatusBadgeProps) {
  if (!status) return null
  const isOk = status === 'typical' || status === 'regular'
  return (
    <span className={isOk ? 'status-badge ok' : 'status-badge warn'}>
      {isOk ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
      <span>{isOk ? typicalLabel : outsideLabel}</span>
    </span>
  )
}

function CycleTrendChart({ points }: { points: TrendPoint[] }) {
  if (points.length < 2) {
    return (
      <p className="empty-note">
        Log at least 3 period starts to plot your cycle length trend.
      </p>
    )
  }

  const width = 460
  const height = 160
  const padX = 36
  const padY = 24
  const plotW = width - padX * 2
  const plotH = height - padY * 2

  const minVal = Math.min(18, ...points.map(p => p.days)) - 2
  const maxVal = Math.max(38, ...points.map(p => p.days)) + 2
  const yFor = (val: number) => padY + ((maxVal - val) / (maxVal - minVal)) * plotH
  const xFor = (idx: number) =>
    points.length === 1
      ? padX + plotW / 2
      : padX + (idx / (points.length - 1)) * plotW

  const bandTop = yFor(35)
  const bandBottom = yFor(21)
  const coords = points.map((p, i) => ({ ...p, x: xFor(i), y: yFor(p.days) }))
  const pathD = coords
    .map((c, i) => (i === 0 ? `M ${c.x} ${c.y}` : `L ${c.x} ${c.y}`))
    .join(' ')

  return (
    <div className="trend-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="trend-svg"
        role="img"
        aria-label={`Cycle length trend across ${points.length} cycles: ${points.map(p => p.days + ' days').join(', ')}`}
      >
        {/* Shaded 21-35d typical reference band */}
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

        <path d={pathD} className="trend-line" fill="none" />

        {coords.map(c => (
          <g key={c.start}>
            <circle
              cx={c.x}
              cy={c.y}
              r="5"
              className={c.outside ? 'trend-dot warn' : 'trend-dot'}
            />
            <text
              x={c.x}
              y={c.y - 10}
              textAnchor="middle"
              className={c.outside ? 'trend-val warn' : 'trend-val'}
            >
              {c.days}d
            </text>
            <text
              x={c.x}
              y={height - 4}
              textAnchor="middle"
              className="trend-date"
            >
              {formatShort(c.start)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

export default function CycleOverview({
  history,
  showEstimates = true,
  onOpenCycleHistory,
}: CycleOverviewProps) {
  const insights = useMemo(
    () => computeCycleInsights(history.periods, history.date),
    [history.periods, history.date],
  )

  const { previousCycleLength, previousPeriodLength, variation, historyRows, trendPoints } = insights

  return (
    <div className="overview-grid">
      {/* My cycles */}
      <section className="card" aria-label="My cycles">
        <div className="card-head">
          <h2>My cycles</h2>
        </div>

        <div className="metric-rows">
          <div className="metric-row">
            <div>
              <span className="metric-label">Previous cycle length</span>
              <strong className="metric-val">
                {previousCycleLength ? `${previousCycleLength.days} days` : '—'}
              </strong>
            </div>
            <StatusBadge
              status={previousCycleLength?.status}
              typicalLabel="Typical"
              outsideLabel="Outside 21–35d"
            />
          </div>

          <div className="metric-row">
            <div>
              <span className="metric-label">Previous period length</span>
              <strong className="metric-val">
                {previousPeriodLength ? `${previousPeriodLength.days} days` : '—'}
              </strong>
            </div>
            <StatusBadge
              status={previousPeriodLength?.status}
              typicalLabel="Typical"
              outsideLabel="Outside 2–7d"
            />
          </div>

          <div className="metric-row">
            <div>
              <span className="metric-label">Cycle length variation</span>
              <strong className="metric-val">
                {variation ? `${variation.min}–${variation.max} days` : '—'}
              </strong>
            </div>
            <StatusBadge
              status={variation?.status}
              typicalLabel="Regular"
              outsideLabel="Variable"
            />
          </div>
        </div>

        <small className="metric-footnote">
          Reference ranges (21–35d cycle, 2–7d flow) are general guidelines. Eile is not a diagnostic tool.
        </small>
      </section>

      {/* Cycle trends */}
      <section className="card" aria-label="Cycle trends">
        <div className="card-head">
          <div>
            <h2>Cycle trends</h2>
            <small>Recorded start-to-start length · shaded band is 21–35 days</small>
          </div>
        </div>
        <CycleTrendChart points={trendPoints} />
      </section>

      {/* Cycle history with dot strips */}
      <section className="card overview-wide" aria-label="Cycle history">
        <div className="card-head">
          <h2>Cycle history</h2>
          <button type="button" className="see-all-btn" onClick={() => onOpenCycleHistory(null)}>
            See all <ChevronRight size={15} />
          </button>
        </div>

        {historyRows.length > 0 ? (
          <div className="dot-history-list">
            {historyRows.map(row => {
              const shownTotal = Math.min(row.cycleLengthDays, 42)
              const overflow = row.cycleLengthDays - shownTotal
              const fertile = showEstimates && !row.isCurrent
                ? getCycleFertileWindow(row.start, row.cycleLengthDays)
                : null
              return (
                <button
                  key={row.start}
                  type="button"
                  className="dot-history-row"
                  onClick={() => onOpenCycleHistory(row.start)}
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
        ) : (
          <p className="empty-note">Log your first period start to see your cycle history here.</p>
        )}
      </section>
    </div>
  )
}
