import { useMemo, useState, type ReactNode } from 'react'
import { AlignJustify, Check, ChevronDown, Activity, ChevronLeft, ChevronRight, Droplet, Heart, Moon, Pill, Plus, Smile, Sparkles, Thermometer, Waves } from 'lucide-react'
import CycleRing from './CycleRing'
import LearnCard, { CrampsGuideCard, type OpenLearn } from './LearnCard'
import SoftIcon from './SoftIcons'
import { formatDay, offsetDay, daysBetween } from './dates'
import { computeCycleEstimates, computeCycleInsights, getCycleFertileWindow, getDayState, type DayIndexEntry } from './dayIndex'
import { formatObservation } from './catalog'
import { clotLogLabel, isClotKind } from './clotLog'
import type { HistoryState, Period, TabName } from './types'
import './insights.css'

const duration = (days: number) => days === 1 ? '1 day' : days + ' days'
const icons = { flow: Droplet, symptoms: Activity, mood: Smile, energy: Moon, digestion: Waves,
  sex: Heart, biometrics: Thermometer, contraceptives: Pill, tests: Sparkles }

export interface DailyLogProps {
  history: HistoryState
  dayIndex: Map<string, DayIndexEntry>
  day: string
  logDay: (category?: string) => void
  onlyLogged?: boolean
}

export function DailyLog({ history, dayIndex, day, logDay, onlyLogged = false }: DailyLogProps) {
  const entries = getDayState(dayIndex, day).observations
  const note = history.notes?.[day]
  const clots = clotLogLabel(entries)
  if (onlyLogged && !entries.length && !note) return null
  return <section className="card daily logged-summary">
    <div className="section-title">
      <h2>{day === history.date ? 'Logged today' : 'Logged on ' + formatDay(day)}</h2>
      <button type="button" onClick={() => logDay('all')}>Edit <ChevronRight size={15}/></button>
    </div>
    {entries.length > 0 ? (
      <div className="logged-tags">
        {entries.filter(o => !isClotKind(o.kind)).map(o => (
          <button key={o.kind} type="button" className="tag-obs" onClick={() => logDay('all')}>
            {formatObservation(o)}
          </button>
        ))}
        {clots && (
          <button type="button" className="tag-obs" onClick={() => logDay('flow')}>
            Blood clots: {clots}
          </button>
        )}
      </div>
    ) : !note && <small>Nothing logged yet. Tap Symptoms, Sex, or Check-in to add entries.</small>}
    {note && <p className="logged-note">{note}</p>}
  </section>
}

export interface DateButtonProps {
  date: string
  day: string
  dayIndex: Map<string, DayIndexEntry>
  history: HistoryState
  setDay: (date: string) => void
  week?: boolean
  projected?: boolean
  band?: string
}

export function DateButton({ date, day, dayIndex, history, setDay, week, projected, band = '' }: DateButtonProps) {
  const state = getDayState(dayIndex, date)
  return <button aria-label={formatDay(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) + (state.period ? ', period' : '') + (state.observations.length ? ', daily log' : '') + (projected ? ', estimated' : '')}
    className={'date-cell ' + band + (state.period ? ' recorded' : '') + (projected ? ' projected' : '')}
    disabled={date > history.date} aria-pressed={date === day} aria-current={date === history.date ? 'date' : undefined}
    onClick={() => setDay(date)}>
    {week && <small>{formatDay(date, { weekday: 'short' })}</small>}
    <span>{Number(date.slice(-2))}</span>
    <i className={state.observations.length ? 'logged' : ''}/>
  </button>
}

interface CycleHeaderProps {
  history: HistoryState
  day: string
  setDay: (date: string) => void
  navigate: (tab: TabName, page?: 'backup') => void
  showEstimates: boolean
  toggleEstimates: () => void
  nightModeButton: ReactNode
}

function CycleHeader({ history, day, setDay, navigate, showEstimates, toggleEstimates, nightModeButton }: CycleHeaderProps) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem('eile.hideBackupTip') === 'yes' }
    catch { return false }
  })
  const [expanded, expand] = useState(false)
  function dismiss() {
    setHidden(true)
    try { localStorage.setItem('eile.hideBackupTip', 'yes') } catch { /* Dismiss for this visit. */ }
  }
  return <div className="mobile-date">
    <div className="cycle-header">
      {nightModeButton}
      <h1>{day === history.date ? 'Your current cycle' : formatDay(day, { weekday: 'long', month: 'short', day: 'numeric' })}</h1>
      <button aria-label="Open settings" onClick={() => navigate('Settings')}><AlignJustify size={21}/></button>
    </div>
    {!hidden && <aside className="backup-tip">
      <strong>Your cycle data stays on this device. Save a copy before switching phones.</strong>
      <div>
        <button onClick={dismiss}>Hide this banner</button>
        <button onClick={() => navigate('Settings', 'backup')}>Backup options</button>
      </div>
    </aside>}
    <div className="day-controls">
      <button aria-label="Previous day" onClick={() => setDay(offsetDay(day, -1))}><ChevronLeft size={17}/></button>
      <button className="mode" aria-expanded={expanded} onClick={() => expand(!expanded)}>
        <span>Mode: <b>{showEstimates ? 'Period tracking' : 'Log only'}</b><ChevronDown size={14}/></span>
      </button>
      <button aria-label="Next day" disabled={day === history.date} onClick={() => setDay(offsetDay(day, 1))}><ChevronRight size={17}/></button>
    </div>
    {expanded && <div className="mode-options">
      <button onClick={() => { toggleEstimates(); expand(false) }}>{showEstimates ? 'Hide calendar estimates' : 'Show calendar estimates'}</button>
      <button onClick={() => navigate('Calendar')}>Choose a date</button>
    </div>}
    {day !== history.date && <button className="today-link" onClick={() => setDay(history.date)}>Back to today</button>}
  </div>
}

interface StatusPillProps {
  status?: string | null
  labels: Record<string, string>
}

function StatusPill({ status, labels }: StatusPillProps) {
  if (!status) return <span className="status-badge neutral">Needs more logs</span>
  if (status === 'typical' || status === 'regular') {
    return <span className="status-badge ok"><Check size={12} /> {labels[status]}</span>
  }
  return <span className="status-badge warn">{labels[status]}</span>
}

interface PhaseGuideConfig {
  title: string
  tone: string
  bullets: string[]
}

interface PhaseGuide extends PhaseGuideConfig {
  key: 'menstrual' | 'fertile' | 'follicular' | 'luteal'
  cycleDay: number
  isEstimate: boolean
}

const PHASE_GUIDES: Record<'menstrual' | 'fertile' | 'follicular' | 'luteal', PhaseGuideConfig> = {
  menstrual: {
    title: 'Menstrual phase',
    tone: 'rose',
    bullets: [
      'Lower energy or fatigue is common during the first days of bleeding.',
      'Cramps, lower-back ache, or headaches often peak early in your flow.',
      'Warmth, hydration, and lighter movement can feel supportive.',
    ],
  },
  fertile: {
    title: 'Est. fertile window',
    tone: 'teal',
    bullets: [
      'Cervical fluid may become clearer, stretchy, or more slippery.',
      'Many people notice steadier energy, sharper focus, or higher drive.',
      'Brief one-sided pelvic twinges can happen around ovulation.',
    ],
  },
  follicular: {
    title: 'Follicular phase',
    tone: 'follicular',
    bullets: [
      'Energy and mood often feel steadier or gradually lift after bleeding ends.',
      'Physical symptoms like cramps and bloating typically ease up.',
      'Cervical fluid may shift gradually from dry or sticky toward creamy.',
    ],
  },
  luteal: {
    title: 'Luteal phase',
    tone: 'luteal',
    bullets: [
      'Energy may gradually wind down in the days before your next period.',
      'Bloating, breast tenderness, cravings, or mood shifts can show up later.',
      'Sleep can feel lighter; logging symptoms helps reveal your own pattern.',
    ],
  },
}

function getPhaseGuide(
  periods: Period[],
  dayIndex: Map<string, DayIndexEntry>,
  day: string,
  today: string,
  showEstimates: boolean,
): PhaseGuide | null {
  if (!periods.length) return null
  const activeIdx = periods.findIndex(p => p.start <= day)
  if (activeIdx === -1) return null

  const active = periods[activeIdx]
  const nextNewer = activeIdx > 0 ? periods[activeIdx - 1] : null
  const cycleDay = daysBetween(active.start, day) + 1
  const est = activeIdx === 0 ? computeCycleEstimates(periods, today) : null
  const cycleLength = nextNewer
    ? daysBetween(active.start, nextNewer.start)
    : (est?.typicalLength ?? 28)
  const fertile = getCycleFertileWindow(active.start, cycleLength)
  const dayState = getDayState(dayIndex, day)

  if (dayState.period) {
    return { ...PHASE_GUIDES.menstrual, key: 'menstrual', cycleDay, isEstimate: false }
  }
  if (showEstimates && fertile && day >= fertile.fertileStart && day <= fertile.fertileEnd) {
    return { ...PHASE_GUIDES.fertile, key: 'fertile', cycleDay, isEstimate: true }
  }
  const pastOvulation = fertile
    ? day > fertile.ovulationDay
    : cycleDay > Math.round(cycleLength / 2)
  if (pastOvulation) {
    return { ...PHASE_GUIDES.luteal, key: 'luteal', cycleDay, isEstimate: Boolean(showEstimates) }
  }
  return { ...PHASE_GUIDES.follicular, key: 'follicular', cycleDay, isEstimate: false }
}

function PhaseGuideCard({ guide }: { guide: PhaseGuide | null }) {
  if (!guide) return null
  return (
    <section className={'card phase-guide-card ' + guide.tone} aria-label="Cycle phase guide">
      <div className="phase-guide-head">
        <div>
          <span className="phase-guide-eyebrow">Common experiences</span>
          <h2>{guide.title}</h2>
        </div>
        <span className={'phase-guide-pill ' + guide.tone}>
          {guide.isEstimate ? 'Calendar estimate' : `Day ${guide.cycleDay}`}
        </span>
      </div>
      <ul className="phase-guide-list">
        {guide.bullets.map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ul>
      <p className="phase-guide-caption">
        {guide.isEstimate
          ? 'General calendar guide · Calendar estimate, not for contraception · Not medical advice'
          : 'General calendar guide · Not medical advice'}
      </p>
    </section>
  )
}

export interface TodayViewProps {
  history: HistoryState
  dayIndex: Map<string, DayIndexEntry>
  day: string
  setDay: (date: string) => void
  navigate: (tab: TabName, page?: 'backup') => void
  openCycle: (start: string) => void
  logPeriod: () => void
  logDay: (category?: string) => void
  showEstimates: boolean
  toggleEstimates: () => void
  nightModeButton: ReactNode
  checkIn: () => void
  openLearn: OpenLearn
}

void icons

export default function TodayView(props: TodayViewProps) {
  const { history, dayIndex, day, setDay, navigate, openCycle, logPeriod, showEstimates, checkIn } = props
  const { date, periods } = history
  const entries = getDayState(dayIndex, day).observations
  const start = offsetDay(day, -((new Date(day).getUTCDay() + 6) % 7))
  const insights = useMemo(() => computeCycleInsights(periods, date), [periods, date])
  const phaseGuide = useMemo(
    () => getPhaseGuide(periods, dayIndex, day, date, showEstimates),
    [periods, dayIndex, day, date, showEstimates],
  )
  const recentRows = insights.historyRows.slice(0, 2)
  return <>
    <CycleHeader {...props}/>
    <div className="page-heading today-title">
      <h1>{day === date ? 'Today' : formatDay(day, { weekday: 'long' })}</h1>
      <span>{formatDay(day, { month: 'long', day: 'numeric', year: 'numeric' })}</span>
      {day !== date && <button className="btn-outline" onClick={() => setDay(date)}>Today</button>}
      <div className="week-arrows">
        <button className="arrow" aria-label="Previous week" onClick={() => setDay(offsetDay(day, -7))}><ChevronLeft/></button>
        <button className="arrow" aria-label="Next week" disabled={offsetDay(start, 7) > date}
          onClick={() => setDay(offsetDay(day, 7) > date ? date : offsetDay(day, 7))}><ChevronRight/></button>
      </div>
    </div>
    <div className="week" role="group" aria-label="Select day">
      {Array.from({ length: 7 }, (_, i) => <DateButton key={i} {...props} date={offsetDay(start, i)} week/>)}
    </div>
    <div className={periods.length > 0 || entries.length || history.notes?.[day] ? 'dashboard' : 'dashboard single-col'}>
      <CycleRing key={day} {...props}/>
      <div className="journal-column" id="daily-log">
        <button type="button" className="feel-today-pill" onClick={() => checkIn()}>
          <span className="feel-today-icon" aria-hidden="true">
            <SoftIcon kind="mood_happy" size={30} />
          </span>
          <span className="feel-today-text">How do you feel today?</span>
          <ChevronRight size={18} className="feel-today-chevron" aria-hidden="true" />
        </button>
        <DailyLog {...props} onlyLogged/>
        {entries.some(entry => entry.kind === 'cramps') && <CrampsGuideCard onOpen={props.openLearn} />}
        {periods.length > 0 && <PhaseGuideCard guide={phaseGuide} />}
        {periods.length > 0 && (
          <section className="card overview-card" aria-label="My cycles">
            <div className="section-title">
              <h2>My cycles</h2>
              <button type="button" onClick={() => navigate('Insights')}>View full insights <ChevronRight size={15}/></button>
            </div>
            <div className="metric-rows">
              <div className="metric-row">
                <div>
                  <span className="metric-label">Previous cycle length</span>
                  <strong className="metric-val">
                    {insights.previousCycleLength ? duration(insights.previousCycleLength.days) : '—'}
                  </strong>
                </div>
                <StatusPill
                  status={insights.previousCycleLength?.status}
                  labels={{ typical: 'Typical', outside: 'Outside typical range' }}
                />
              </div>
              <div className="metric-row">
                <div>
                  <span className="metric-label">Previous period length</span>
                  <strong className="metric-val">
                    {insights.previousPeriodLength ? duration(insights.previousPeriodLength.days) : '—'}
                  </strong>
                </div>
                <StatusPill
                  status={insights.previousPeriodLength?.status}
                  labels={{ typical: 'Typical', outside: 'Outside typical range' }}
                />
              </div>
              <div className="metric-row">
                <div>
                  <span className="metric-label">Cycle length variation</span>
                  <strong className="metric-val">
                    {insights.variation
                      ? insights.variation.spread === 0
                        ? 'No variation'
                        : duration(insights.variation.spread)
                      : '—'}
                  </strong>
                </div>
                <StatusPill
                  status={insights.variation?.status}
                  labels={{ regular: 'Regular', variable: 'Variable' }}
                />
              </div>
            </div>
            <p className="metric-footnote">
              Reference ranges (21–35d cycle, 2–7d period) are general guides, not a diagnosis.
            </p>
          </section>
        )}
      </div>
    </div>
    {periods.length > 0 && <div className="today-overview">

      <section className="card overview-card" aria-label="Recent cycles">
        <div className="section-title">
          <h2>Recent cycles</h2>
          <button type="button" onClick={() => navigate('Insights')}>See all <ChevronRight size={15}/></button>
        </div>
        <div className="dot-history-list in-modal">
          {recentRows.map(row => {
            const shownTotal = Math.min(row.cycleLengthDays, 36)
            const overflow = row.cycleLengthDays - shownTotal
            const fertile = showEstimates && !row.isCurrent
              ? getCycleFertileWindow(row.start, row.cycleLengthDays)
              : null
            return (
              <button
                key={row.start}
                type="button"
                className="dot-history-row"
                onClick={() => openCycle(row.start)}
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
                        ? `Started ${formatDay(row.start)}`
                        : `${formatDay(row.start)} – ${formatDay(row.cycleEnd)}`}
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
        <button type="button" className="btn-outline log-prev-btn" onClick={logPeriod}>
          <Plus size={15} /> Log previous cycle
        </button>
      </section>
    </div>}
    <LearnCard date={date} onOpen={props.openLearn} />
  </>
}
