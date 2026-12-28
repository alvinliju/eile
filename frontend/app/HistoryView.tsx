import { useMemo, useState, type CSSProperties } from 'react'
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Moon,
  Plus,
  Printer,
  Smile,
  Thermometer,
  Waves,
  type LucideIcon,
} from 'lucide-react'
import SegmentedControl from './ui/SegmentedControl'
import { DEFAULT_CATALOG, formatObservation } from './catalog'
import { clotLogLabel, isClotKind } from './clotLog'
import './insights.css'
import { daysBetween } from './dates'
import {
  computeCycleInsights,
  computeFineGrainedInsights,
  computePatternCards,
  getCycleFertileWindow,
} from './dayIndex'
import type { HistoryState, Observation, Period } from './types'

interface CycleRow {
  start: string
  end: string | null
  hasKnownEnd: boolean
  durationDays: number
  cycleLengthDays: number
  cycleEnd: string
  year: string
  isCurrent: boolean
}

interface FertileWindow {
  ovulationIdx: number
  fertileStartIdx: number
  fertileEndIdx: number
  ovulationDay: string
  fertileStart: string
  fertileEnd: string
}

interface PatternCell {
  day: string
  cycleDay: number
  inBounds: boolean
  isPeriod: boolean
  isFertile: boolean
  isOvulation: boolean
  hasMatch: boolean
  hasOtherLog: boolean
  isUnlogged: boolean
}

interface PatternRow {
  start: string
  label: string
  subtitle: string
  isCurrent: boolean
  cells: PatternCell[]
}

interface PatternCard {
  kind: string
  label: string
  categoryId: string
  count: number
  cyclesMatched: number
  totalCycles: number
  anchorLabel: string
  summary: string
  rows: PatternRow[]
}

interface BbtPoint {
  day: string
  value: number
  cycleDay: number | null
}

interface StatusPillProps {
  status?: string | null
  labels: Record<string, string>
}

export interface HistoryViewProps {
  history: HistoryState
  showEstimates?: boolean
  onSelectDay?: (day: string) => void
  onOpenCycleHistory?: (start: string | null) => void
  onLogPeriod?: () => void
}

const categoryIcons: Record<string, LucideIcon> = {
  symptoms: Activity,
  mood: Smile,
  energy: Moon,
  digestion: Waves,
}

const duration = (days: number): string => (days === 1 ? '1 day' : `${days} days`)

function addDays(isoDay: string, offset: number): string {
  const d = new Date(isoDay + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

function formatShort(isoDay: string): string {
  return new Date(isoDay + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function buildAllCycles(periods: Period[] = [], today: string): CycleRow[] {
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

function StatusPill({ status, labels }: StatusPillProps) {
  if (!status) return <span className="status-badge neutral">Needs more logs</span>
  if (status === 'typical' || status === 'regular') {
    return (
      <span className="status-badge ok">
        <Check size={12} /> {labels[status]}
      </span>
    )
  }
  return <span className="status-badge warn">{labels[status]}</span>
}

function PatternCardRail({
  cards,
  showEstimates,
}: {
  cards: PatternCard[]
  showEstimates: boolean
}) {
  const [idx, setIdx] = useState(0)
  if (!cards.length) return null

  const activeIdx = Math.min(idx, cards.length - 1)
  const card = cards[activeIdx]
  const Icon = categoryIcons[card.categoryId] ?? Activity

  const headerCells = card.rows[0]?.cells ?? []
  const isOvulationAnchored = card.anchorLabel === 'Est. ovulation'

  return (
    <section className="card pattern-rail" aria-label="My symptom and mood patterns">
      <div className="pattern-rail-head">
        <div>
          <h2>My symptom &amp; mood patterns</h2>
          <small>Based only on your local logs across recent cycles</small>
        </div>
        {cards.length > 1 && (
          <div className="pattern-pager" role="group" aria-label="Browse symptom and mood patterns">
            <button
              type="button"
              className="pager-btn"
              aria-label="Previous pattern"
              disabled={activeIdx === 0}
              onClick={() => setIdx(Math.max(0, activeIdx - 1))}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="pager-count" aria-live="polite">
              {activeIdx + 1} of {cards.length}
            </span>
            <button
              type="button"
              className="pager-btn"
              aria-label="Next pattern"
              disabled={activeIdx >= cards.length - 1}
              onClick={() => setIdx(Math.min(cards.length - 1, activeIdx + 1))}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      <article className="pattern-card">
        <div className="pattern-card-top">
          <span className={'symbol ' + card.categoryId} aria-hidden="true">
            <Icon size={20} />
          </span>
          <div>
            <h3>{card.label}</h3>
            <small>
              {card.count}× logged · Aligned to {card.anchorLabel}
            </small>
          </div>
        </div>

        <p className="pattern-summary">{card.summary}</p>

        <div className="pattern-grid" role="table" aria-label={`${card.label} across recent cycles`}>
          <div className="pattern-grid-header" role="row">
            <span className="pattern-row-label" role="columnheader">Cycle</span>
            <div className="pattern-cells">
              {headerCells.map((cell, i) => (
                <span key={i} className="pattern-col-label" role="columnheader">
                  {isOvulationAnchored
                    ? i === 4
                      ? 'Ov'
                      : i < 4
                        ? `${i - 4}`
                        : `+${i - 4}`
                    : `D${cell.cycleDay}`}
                </span>
              ))}
            </div>
          </div>

          {card.rows.map(row => (
            <div key={row.start} className="pattern-grid-row" role="row">
              <div className="pattern-row-label" role="rowheader">
                <strong>{row.label}</strong>
                <small>{row.subtitle}</small>
              </div>
              <div className="pattern-cells">
                {row.cells.map(cell => {
                  const statusParts = [`Cycle day ${cell.cycleDay}`, formatShort(cell.day)]
                  if (cell.hasMatch) statusParts.push(`${card.label} logged`)
                  else if (cell.hasOtherLog) statusParts.push('Other entry logged')
                  else if (cell.isUnlogged) statusParts.push('Not logged')
                  if (cell.isPeriod) statusParts.push('Period')
                  if (showEstimates && cell.isOvulation) statusParts.push('Est. ovulation')
                  else if (showEstimates && cell.isFertile) statusParts.push('Est. fertile window')

                  let cls = 'pattern-cell'
                  if (!cell.inBounds) cls += ' out-of-bounds'
                  else if (cell.hasMatch) cls += ' match'
                  else if (cell.hasOtherLog) cls += ' other-log'
                  else cls += ' unlogged'

                  if (cell.isPeriod) cls += ' period'
                  if (showEstimates && cell.isOvulation) cls += ' ovulation'
                  else if (showEstimates && cell.isFertile) cls += ' fertile'

                  return (
                    <span
                      key={cell.day}
                      role="cell"
                      className={cls}
                      title={statusParts.join(' · ')}
                      aria-label={statusParts.join(', ')}
                    >
                      <i aria-hidden="true" />
                    </span>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="pattern-legend">
          <span><i className="legend-dot period" /> Period</span>
          <span><i className="legend-dot match" /> {card.label}</span>
          <span><i className="legend-dot other" /> Other log</span>
          <span><i className="legend-dot unlogged" /> Not logged</span>
          {showEstimates && (
            <span><i className="legend-dot fertile" /> Est. fertile / ovulation</span>
          )}
        </div>
        {showEstimates && (
          <small className="pattern-disclaimer">
            Calendar estimates are not for contraception.
          </small>
        )}
      </article>
    </section>
  )
}

function DetailedCycleTrendChart({
  cycles,
  medianCycle,
}: {
  cycles: CycleRow[]
  medianCycle: number | null
}) {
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
  const yFor = (val: number) => padY + ((maxVal - val) / (maxVal - minVal)) * plotH
  const xFor = (idx: number) => padX + (idx / (points.length - 1)) * plotW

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

        {coords.map((c, i) => (
          <g key={c.start}>
            <circle cx={c.x} cy={c.y} r="4.5" className={c.outside ? 'trend-dot warn' : 'trend-dot'} />
            <text x={c.x} y={c.y - 9} textAnchor="middle" className={c.outside ? 'trend-val warn' : 'trend-val'}>
              {c.days}d
            </text>
            <text x={c.x} y={height - 4} textAnchor="middle" className="trend-date">
              {(coords.length <= 8 || i % 2 === 0) && formatShort(c.start)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

function PeriodDurationChart({ cycles }: { cycles: CycleRow[] }) {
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
  const yFor = (d: number) => padY + ((maxDays - d) / maxDays) * plotH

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
                {(bars.length <= 8 || i % 2 === 0) && formatShort(b.start)}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function BbtChart({ series, avgBbt }: { series: BbtPoint[]; avgBbt: number | null }) {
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
  const yFor = (v: number) => padY + ((maxVal - v) / span) * plotH
  const xFor = (idx: number) => padX + (idx / (series.length - 1)) * plotW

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
        {coords.map((c, i) => (
          <g key={c.day}>
            <circle cx={c.x} cy={c.y} r="4.5" className="bbt-dot" />
            <text x={c.x} y={height - 4} textAnchor="middle" className="trend-date">
              {(coords.length <= 8 || i % 2 === 0) && formatShort(c.day)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

const MATRIX_MAX_DAYS = 42

function matrixToneForCategory(categoryId: string): 'warm' | 'rose' | 'indigo' | 'teal' {
  if (categoryId === 'mood' || categoryId === 'energy') return 'warm'
  if (categoryId === 'flow') return 'rose'
  if (categoryId === 'symptoms' || categoryId === 'digestion') return 'indigo'
  return 'teal'
}

interface CycleDayMatrixProps {
  row: CycleRow
  observations: Observation[]
  kindToCategory: Map<string, string>
  fertile: FertileWindow | null
  showEstimates: boolean
}

function CycleDayMatrix({
  row,
  observations,
  kindToCategory,
  fertile,
  showEstimates,
}: CycleDayMatrixProps) {
  const totalDays = Math.min(row.cycleLengthDays, MATRIX_MAX_DAYS)
  const overflow = row.cycleLengthDays - totalDays

  const { obsRows } = useMemo(() => {
    const byKind = new Map<
      string,
      { kind: string; label: string; tone: 'warm' | 'rose' | 'indigo' | 'teal'; days: Set<number> }
    >()
    for (const obs of observations) {
      if (obs.day < row.start || obs.day > row.cycleEnd) continue
      const idx = daysBetween(row.start, obs.day)
      if (idx < 0 || idx >= totalDays) continue
      let entry = byKind.get(obs.kind)
      if (!entry) {
        const categoryId = kindToCategory.get(obs.kind) ?? 'symptoms'
        entry = {
          kind: obs.kind,
          label: formatObservation({ kind: obs.kind }),
          tone: matrixToneForCategory(categoryId),
          days: new Set(),
        }
        byKind.set(obs.kind, entry)
      }
      entry.days.add(idx)
    }
    const list = Array.from(byKind.values()).sort(
      (a, b) => b.days.size - a.days.size || a.label.localeCompare(b.label),
    )
    return { obsRows: list }
  }, [row.start, row.cycleEnd, totalDays, observations, kindToCategory])

  const dayNumbers = useMemo(
    () =>
      Array.from({ length: totalDays }, (_, i) => {
        const d = i + 1
        return d === 1 || d % 5 === 0 ? String(d) : ''
      }),
    [totalDays],
  )

  const gridStyle = { '--matrix-cols': totalDays } as CSSProperties

  return (
    <div className="cycle-matrix">
      <div className="cycle-matrix-scroll">
        <div className="cycle-matrix-inner">
          <div className="matrix-row matrix-header-row">
            <span className="matrix-label matrix-axis-title">Cycle day</span>
            <div className="matrix-cells" style={gridStyle}>
              {dayNumbers.map((num, i) => (
                <span key={i} className="matrix-day-num" aria-hidden="true">
                  {num}
                </span>
              ))}
            </div>
            {overflow > 0 && <span className="dot-overflow">+{overflow}d</span>}
          </div>

          <div className="matrix-row matrix-bar-row" aria-hidden="true">
            <span className="matrix-label" />
            <div className="matrix-cells matrix-bar-cells" style={gridStyle}>
              {Array.from({ length: totalDays }, (_, i) => {
                let cls = 'matrix-bar-seg'
                if (i < row.durationDays) cls += ' bleed'
                else if (showEstimates && fertile && i === fertile.ovulationIdx) cls += ' ovulation'
                else if (
                  showEstimates &&
                  fertile &&
                  i >= fertile.fertileStartIdx &&
                  i <= fertile.fertileEndIdx
                ) {
                  cls += ' fertile'
                }
                return <i key={i} className={cls} />
              })}
            </div>
          </div>

          {obsRows.length > 0 ? (
            obsRows.map(item => (
              <div key={item.kind} className="matrix-row matrix-obs-row">
                <span className="matrix-label" title={item.label}>
                  {item.label}
                </span>
                <div className="matrix-cells" style={gridStyle}>
                  {Array.from({ length: totalDays }, (_, i) => {
                    const hit = item.days.has(i)
                    return (
                      <span
                        key={i}
                        className={hit ? `matrix-dot hit ${item.tone}` : 'matrix-dot'}
                        title={hit ? `${item.label} · Day ${i + 1}` : undefined}
                        aria-label={hit ? `${item.label} on cycle day ${i + 1}` : undefined}
                      />
                    )
                  })}
                </div>
              </div>
            ))
          ) : (
            <p className="matrix-empty">No daily logs recorded in this cycle.</p>
          )}
        </div>
      </div>
    </div>
  )
}

export default function HistoryView({
  history,
  showEstimates = true,
  onSelectDay,
  onOpenCycleHistory,
  onLogPeriod,
}: HistoryViewProps) {
  const [historyScope, setHistoryScope] = useState<'recent' | 'all'>('recent')
  const [showMatrix, setShowMatrix] = useState(false)
  const [copied, setCopied] = useState<boolean | 'unavailable'>(false)
  const [includeSymptoms, setIncludeSymptoms] = useState(true)
  const [includeMoods, setIncludeMoods] = useState(false)
  const [includeNotes, setIncludeNotes] = useState(false)

  const { periods, observations = [], date, catalog = DEFAULT_CATALOG, notes } = history

  const kindToCategory = useMemo(() => {
    const map = new Map<string, string>()
    for (const cat of DEFAULT_CATALOG) {
      for (const item of cat.items) map.set(item.kind, cat.id)
    }
    for (const cat of catalog) {
      for (const item of cat.items) map.set(item.kind, cat.id)
    }
    return map
  }, [catalog])

  const allCycles = useMemo(() => buildAllCycles(periods, date), [periods, date])
  const cycleInsights = useMemo(() => computeCycleInsights(periods, date), [periods, date])
  const fine = useMemo(
    () => computeFineGrainedInsights(periods, observations, date),
    [periods, observations, date],
  )
  const patternCards = useMemo(
    () => computePatternCards(periods, observations, date, showEstimates, catalog),
    [periods, observations, date, showEstimates, catalog],
  )

  const visibleCycles = historyScope === 'recent' ? allCycles.slice(0, 6) : allCycles

  const groupedByYear = useMemo(() => {
    const groups = new Map<string, CycleRow[]>()
    for (const row of visibleCycles) {
      if (!groups.has(row.year)) groups.set(row.year, [])
      groups.get(row.year)!.push(row)
    }
    return Array.from(groups.entries())
  }, [visibleCycles])

  const maxSymptomCount = useMemo(
    () => Math.max(1, ...fine.topSymptoms.map(s => s.count)),
    [fine.topSymptoms],
  )

  const physicalItems = useMemo(
    () => (catalog.find(c => c.id === 'symptoms') ?? DEFAULT_CATALOG.find(c => c.id === 'symptoms'))?.items ?? [],
    [catalog],
  )
  const moodItems = useMemo(
    () => (catalog.find(c => c.id === 'mood') ?? DEFAULT_CATALOG.find(c => c.id === 'mood'))?.items ?? [],
    [catalog],
  )

  const report = useMemo(() => {
    const activeItems = [
      ...(includeSymptoms ? physicalItems : []),
      ...(includeMoods ? moodItems : []),
    ]
    const activeKindSet = new Set(activeItems.map(i => i.kind))
    const selectedObs = activeItems.length
      ? observations.filter(o => activeKindSet.has(o.kind))
      : []
    const allLoggedDays = new Set(observations.map(o => o.day))
    const selectedDays = new Set(selectedObs.map(o => o.day))
    const recent6 = allCycles.slice(0, 6)
    const clotDays = new Map<string, Observation[]>()
    const earliest = recent6.at(-1)?.start
    if (includeSymptoms) {
      for (const entry of observations) {
        if (!isClotKind(entry.kind) || entry.day > date || (earliest && entry.day < earliest)) continue
        const entries = clotDays.get(entry.day) ?? []
        entries.push(entry)
        clotDays.set(entry.day, entries)
      }
    }
    const clotEntries = Array.from(clotDays, ([day, entries]) => ({ day, label: clotLogLabel(entries) }))
      .filter(entry => entry.label !== null)
      .sort((a, b) => b.day.localeCompare(a.day))

    const rows = recent6.map(cycle => {
      const entries = selectedObs.filter(o => o.day >= cycle.start && o.day <= cycle.cycleEnd)
      const counts = activeItems
        .map(item => {
          const n = entries.filter(o => o.kind === item.kind).length
          return n ? `${item.label} (${n})` : null
        })
        .filter((x): x is string => Boolean(x))

      const stripLen = Math.min(cycle.cycleLengthDays, 35)
      let loggedCount = 0
      const strip = Array.from({ length: stripLen }, (_, i) => {
        const d = addDays(cycle.start, i)
        const isPeriod = i < cycle.durationDays
        const hasSelected = selectedDays.has(d)
        const hasAny = allLoggedDays.has(d)
        if (hasAny) loggedCount += 1
        return {
          day: d,
          kind: hasSelected ? 'selected' : isPeriod ? 'period' : hasAny ? 'other' : 'unlogged',
        }
      })

      return {
        start: cycle.start,
        cycleLabel: cycle.isCurrent ? 'In progress' : `${cycle.cycleLengthDays} d`,
        periodLabel: cycle.end ? `${cycle.durationDays} d` : 'End unknown',
        countsText: counts.join(', ') || 'No entries logged',
        strip,
        overflow: cycle.cycleLengthDays - stripLen,
        loggedCount,
      }
    })

    const noteEntries = includeNotes && notes && typeof notes === 'object'
      ? Object.entries(notes)
          .filter(([, text]) => typeof text === 'string' && text.trim().length > 0)
          .filter(([day]) => {
            if (!recent6.length) return true
            const earliest = recent6[recent6.length - 1].start
            return day >= earliest && day <= date
          })
          .sort((a, b) => b[0].localeCompare(a[0]))
      : []

    const showDetailsCol = includeSymptoms || includeMoods
    const title = [
      'Start',
      'Cycle',
      'Period',
      ...(showDetailsCol ? ['Logged entries'] : []),
    ]
    const summary = computeFineGrainedInsights(periods, selectedObs, date)
      .appointmentSummaryText
      .split('\n')
      .filter(line => showDetailsCol || !/symptoms/i.test(line))
      .join('\n')

    const note = showDetailsCol
      ? 'Counts show days logged. Hollow dots and missing entries represent unlogged gaps, not symptom-free days.'
      : ''

    const textLines = [summary]
    if (rows.length) {
      textLines.push(title.join(' | '))
      for (const r of rows) {
        const cols = [r.start, r.cycleLabel, r.periodLabel, ...(showDetailsCol ? [r.countsText] : [])]
        textLines.push(cols.join(' | '))
      }
      if (note) textLines.push(note)
    }
    if (clotEntries.length) {
      textLines.push('', 'Blood clots')
      for (const { day, label } of clotEntries) textLines.push(`${day}: ${label}`)
    }
    if (includeNotes) {
      textLines.push('')
      textLines.push('Personal notes:')
      if (noteEntries.length) {
        for (const [d, t] of noteEntries) textLines.push(`${d}: ${t.trim()}`)
      } else {
        textLines.push('None recorded in this period.')
      }
    }

    return {
      summary,
      title,
      rows,
      note,
      noteEntries,
      clotEntries,
      showDetailsCol,
      text: textLines.join('\n'),
    }
  }, [
    periods,
    observations,
    notes,
    date,
    includeSymptoms,
    includeMoods,
    includeNotes,
    allCycles,
    physicalItems,
    moodItems,
  ])

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(report.text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied('unavailable')
    }
  }

  const hasEstimates =
    showEstimates &&
    visibleCycles.some(row => !row.isCurrent && getCycleFertileWindow(row.start, row.cycleLengthDays))

  return (
    <div className="view-stack insights">
      {periods.length > 0 && (
        <div className="insights-top-grid">
          <section className="card" aria-label="My cycles status">
            <h2>My cycles</h2>
            <div className="metric-rows">
              <div className="metric-row">
                <div>
                  <span className="metric-label">Previous cycle length</span>
                  <strong className="metric-val">
                    {cycleInsights.previousCycleLength
                      ? duration(cycleInsights.previousCycleLength.days)
                      : '—'}
                  </strong>
                </div>
                <StatusPill
                  status={cycleInsights.previousCycleLength?.status}
                  labels={{ typical: 'Typical', outside: 'Outside typical range' }}
                />
              </div>
              <div className="metric-row">
                <div>
                  <span className="metric-label">Previous period length</span>
                  <strong className="metric-val">
                    {cycleInsights.previousPeriodLength
                      ? duration(cycleInsights.previousPeriodLength.days)
                      : '—'}
                  </strong>
                </div>
                <StatusPill
                  status={cycleInsights.previousPeriodLength?.status}
                  labels={{ typical: 'Typical', outside: 'Outside typical range' }}
                />
              </div>
              <div className="metric-row">
                <div>
                  <span className="metric-label">Cycle length variation</span>
                  <strong className="metric-val">
                    {cycleInsights.variation
                      ? cycleInsights.variation.spread === 0
                        ? 'No variation'
                        : duration(cycleInsights.variation.spread)
                      : '—'}
                  </strong>
                </div>
                <StatusPill
                  status={cycleInsights.variation?.status}
                  labels={{ regular: 'Regular', variable: 'Variable' }}
                />
              </div>
            </div>
            <p className="metric-footnote">
              Reference ranges (21–35d cycle, 2–7d period) are general guides, not a diagnosis.
            </p>
          </section>

          <section className="card insight-stats" aria-label="Cycle summary">
            <div>
              <small>Last period start</small>
              <strong>{formatShort(periods[0].start)}</strong>
            </div>
            <div>
              <small>Median cycle</small>
              {fine.gapsCount ? <strong>{fine.medianCycle} days</strong> : <p>Log a second start</p>}
            </div>
            <div>
              <small>Average period</small>
              {fine.durationSampleSize ? (
                <strong>{fine.avgDuration} {fine.avgDuration === 1 ? 'day' : 'days'}</strong>
              ) : (
                <p>Add an end date</p>
              )}
            </div>
            {fine.spread !== null && (
              <div>
                <small>Cycle range</small>
                <strong>{fine.minCycle}–{fine.maxCycle} days</strong>
              </div>
            )}
          </section>
        </div>
      )}

      <PatternCardRail cards={patternCards} showEstimates={showEstimates} />

      <div className="insight-charts">
        {fine.gapsCount >= 2 && (
          <section className="card" aria-label="Cycle length trend">
            <h2>Cycle length</h2>
            <small>Last {fine.gapsCount} cycles · Dashed line shows the median</small>
            <DetailedCycleTrendChart cycles={allCycles} medianCycle={fine.medianCycle} />
          </section>
        )}

        {fine.durationSampleSize >= 2 && (
          <section className="card" aria-label="Period duration graph">
            <h2>Period length</h2>
            <small>Last {fine.durationSampleSize} periods with end dates</small>
            <PeriodDurationChart cycles={allCycles} />
          </section>
        )}

        {fine.topSymptoms.length > 0 && (
          <section className="card" aria-label="Symptom patterns">
            <h2>Most logged</h2>
            <div className="pattern-list">
              {fine.topSymptoms.map(item => (
                <div key={item.kind} className="pattern-row">
                  <div className="pattern-top">
                    <strong>{formatObservation({ kind: item.kind })}</strong>
                    <span className="pattern-meta">
                      {item.count}×{item.typicalDay && ' · ' + item.typicalDay}
                    </span>
                  </div>
                  <div className="pattern-bar-track">
                    <span
                      className="pattern-bar-fill"
                      style={{ width: (100 * item.count) / maxSymptomCount + '%' }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {fine.recentBbt.length > 0 && (
          <section className="card" aria-label="Basal body temperature">
            <h2><Thermometer size={17} /> Basal temperature</h2>
            {fine.recentBbt.length > 1 && (
              <small>Last {fine.recentBbt.length} readings · Average {fine.avgBbt} °C</small>
            )}
            <BbtChart series={fine.recentBbt} avgBbt={fine.avgBbt} />
          </section>
        )}
      </div>

      {periods.length > 0 && (
        <section className="card" aria-label="Cycle history">
          <div className="card-head">
            <h2>Cycle history</h2>
            <div className="history-head-controls">
              <button
                type="button"
                role="switch"
                aria-checked={showMatrix}
                className={'matrix-switch' + (showMatrix ? ' on' : '')}
                onClick={() => setShowMatrix(v => !v)}
              >
                <span className="matrix-switch-label">Show data</span>
                <span className="matrix-switch-track" aria-hidden="true">
                  <span className="matrix-switch-thumb" />
                </span>
              </button>
              {allCycles.length > 6 && (
                <SegmentedControl
                  label="Cycle history range"
                  value={historyScope}
                  onChange={setHistoryScope}
                  options={[
                    { value: 'recent', label: 'Last 6 cycles' },
                    { value: 'all', label: 'All', count: allCycles.length },
                  ]}
                />
              )}
            </div>
          </div>
          <div className="history-modal-legend">
            <span><i className="cycle-dot bleed" /> Period</span>
            {hasEstimates && (
              <>
                <span><i className="cycle-dot fertile" /> Est. fertile window</span>
                <span><i className="cycle-dot ovulation" /> Est. ovulation</span>
              </>
            )}
          </div>
          {hasEstimates && <small>Calendar estimates are not for contraception.</small>}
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
                    const openRow = () =>
                      onOpenCycleHistory ? onOpenCycleHistory(row.start) : onSelectDay?.(row.start)

                    if (showMatrix) {
                      return (
                        <div key={row.start} className="dot-history-row matrix-open">
                          <button
                            type="button"
                            className="dot-history-top matrix-row-head"
                            onClick={openRow}
                          >
                            <div>
                              <strong>
                                {row.isCurrent
                                  ? `Current cycle: ${duration(row.cycleLengthDays)}`
                                  : duration(row.cycleLengthDays)}
                              </strong>
                              <small>
                                {row.isCurrent
                                  ? `Started ${formatShort(row.start)}`
                                  : `${formatShort(row.start)} – ${formatShort(row.cycleEnd)}`}
                              </small>
                            </div>
                            <ChevronRight size={16} className="row-chevron" />
                          </button>
                          <CycleDayMatrix
                            row={row}
                            observations={observations}
                            kindToCategory={kindToCategory}
                            fertile={fertile}
                            showEstimates={showEstimates}
                          />
                        </div>
                      )
                    }

                    return (
                      <button
                        key={row.start}
                        type="button"
                        className="dot-history-row"
                        onClick={openRow}
                      >
                        <div className="dot-history-top">
                          <div>
                            <strong>
                              {row.isCurrent
                                ? `Current cycle: ${duration(row.cycleLengthDays)}`
                                : duration(row.cycleLengthDays)}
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
          {onLogPeriod && (
            <button type="button" className="btn-outline log-prev-btn" onClick={onLogPeriod}>
              <Plus size={15} /> Log previous cycle
            </button>
          )}
        </section>
      )}

      <details className="card appointment">
        <summary>Appointment summary</summary>
        <div className="report-options">
          <label className="report-option">
            <input
              type="checkbox"
              checked={includeSymptoms}
              onChange={e => {
                setIncludeSymptoms(e.target.checked)
                setCopied(false)
              }}
            />
            Include physical symptoms and blood clots
          </label>
          <label className="report-option">
            <input
              type="checkbox"
              checked={includeMoods}
              onChange={e => {
                setIncludeMoods(e.target.checked)
                setCopied(false)
              }}
            />
            Include moods
          </label>
          <label className="report-option">
            <input
              type="checkbox"
              checked={includeNotes}
              onChange={e => {
                setIncludeNotes(e.target.checked)
                setCopied(false)
              }}
            />
            Include personal notes
          </label>
        </div>

        <div className="report-preview">
          <p>{report.summary}</p>
          {report.rows.length > 0 && (
            <>
              <h3>Cross-cycle timeline</h3>
              {report.showDetailsCol && (
                <div className="report-timeline-legend">
                  <span><i className="tl-dot period" /> Period</span>
                  <span><i className="tl-dot selected" /> Selected symptom/mood</span>
                  <span><i className="tl-dot other" /> Other log</span>
                  <span><i className="tl-dot unlogged" /> Unlogged gap</span>
                </div>
              )}
              <table>
                <thead>
                  <tr>
                    <th>Start</th>
                    <th>Cycle</th>
                    <th>Period</th>
                    {report.showDetailsCol && <th>Timeline &amp; logged entries</th>}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map(row => (
                    <tr key={row.start}>
                      <td>{row.start}</td>
                      <td>{row.cycleLabel}</td>
                      <td>{row.periodLabel}</td>
                      {report.showDetailsCol && (
                        <td>
                          <div className="report-strip" aria-hidden="true">
                            {row.strip.map(cell => (
                              <i key={cell.day} className={'tl-dot ' + cell.kind} />
                            ))}
                            {row.overflow > 0 && <span className="dot-overflow">+{row.overflow}d</span>}
                          </div>
                          <div className="report-counts">{row.countsText}</div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {report.note && <small>{report.note}</small>}
            </>
          )}

          {report.clotEntries.length > 0 && (
            <div className="report-notes">
              <h3>Blood clots</h3>
              <ul>
                {report.clotEntries.map(({ day, label }) => (
                  <li key={day}><strong>{day}</strong> — {label}</li>
                ))}
              </ul>
            </div>
          )}

          {includeNotes && (
            <div className="report-notes">
              <h3>Personal notes</h3>
              {report.noteEntries.length > 0 ? (
                <ul>
                  {report.noteEntries.map(([day, text]) => (
                    <li key={day}>
                      <strong>{day}</strong> — {text.trim()}
                    </li>
                  ))}
                </ul>
              ) : (
                <small>No personal notes recorded in these cycles.</small>
              )}
            </div>
          )}
        </div>

        <div className="card-row">
          <button type="button" className="primary" onClick={() => window.print()}>
            <Printer size={16} /> Print / Save PDF
          </button>
          <button type="button" className="btn-outline" onClick={handleCopySummary}>
            {copied === true ? <Check size={14} /> : <ClipboardCopy size={14} />}
            <span>{copied === true ? 'Copied summary' : 'Copy appointment summary'}</span>
          </button>
        </div>
        {copied === 'unavailable' && (
          <p role="alert">Select and copy the text above. Clipboard access is unavailable.</p>
        )}
      </details>
    </div>
  )
}
