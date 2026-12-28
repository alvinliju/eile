import { daysBetween } from './dates'
import { DEFAULT_CATALOG, defaultKindLabels } from './catalog'
import { isClotKind } from './clotLog'
import type { CatalogCategory, CatalogItem, CycleSummary, Observation, Period } from './types'

export const OBSERVATION_KINDS: CatalogItem[] = DEFAULT_CATALOG.flatMap(cat => cat.items)
export const observationLabels: Record<string, string> = defaultKindLabels

export interface DayIndexEntry {
  period: Period | null
  isStart: boolean
  isEnd: boolean
  observations: Observation[]
}

export interface CycleRhythmRow {
  start: string
  end: string | null
  hasKnownEnd: boolean
  durationDays: number
  cycleLengthDays: number
  isCurrent: boolean
}

export interface OpenPeriodNudge {
  period: Period
  daysSinceStart: number
}

export interface UnlockProgress {
  startsCount: number
  startsTarget: number
  rhythmUnlocked: boolean
  completedCount: number
  completedTarget: number
  durationUnlocked: boolean
}

export interface TimelineGroup {
  day: string
  periods: Period[]
  observations: Observation[]
}

export interface ProjectedContinuation {
  days: Set<string>
  expectedLength: number
  isPersonal: boolean
}

export interface CycleLengthMetric {
  days: number
  status: 'typical' | 'outside'
}

export interface CycleVariationMetric {
  min: number
  max: number
  spread: number
  status: 'regular' | 'variable'
}

export interface CycleHistoryRow extends CycleRhythmRow {
  cycleEnd: string
}

export interface CycleTrendPoint {
  start: string
  days: number
  outside: boolean
}

export interface CycleInsights {
  previousCycleLength: CycleLengthMetric | null
  previousPeriodLength: CycleLengthMetric | null
  variation: CycleVariationMetric | null
  historyRows: CycleHistoryRow[]
  trendPoints: CycleTrendPoint[]
}

export interface CycleFertileWindow {
  ovulationIdx: number
  fertileStartIdx: number
  fertileEndIdx: number
  ovulationDay: string
  fertileStart: string
  fertileEnd: string
}

export interface CycleEstimates {
  isPersonal: boolean
  typicalLength: number
  nextPeriodStart: string
  daysUntilNextPeriod: number
  ovulationDay: string | null
  daysUntilOvulation: number | null
  fertileStart: string | null
  fertileEnd: string | null
  inFertileWindow: boolean
}

export interface TopSymptomInsight {
  kind: string
  count: number
  typicalDay: string | null
}

export interface BbtPoint {
  day: string
  value: number
  cycleDay: number | null
}

export interface FineGrainedInsights {
  medianCycle: number | null
  minCycle: number | null
  maxCycle: number | null
  spread: number | null
  gapsCount: number
  avgDuration: number | null
  durationSampleSize: number
  topSymptoms: TopSymptomInsight[]
  recentBbt: BbtPoint[]
  avgBbt: number | null
  appointmentSummaryText: string
}

export interface CurrentPhaseInfo {
  name: string
  tone: 'neutral' | 'rose' | 'teal' | 'amber' | 'sage'
  energy: string
  bbt: number | null
  cycleDay: number | null
  typicalLength: number
  progress: number
  isEstimate: boolean
}

export interface PatternCell {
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

export interface PatternRow {
  start: string
  label: string
  subtitle: string
  isCurrent: boolean
  cells: PatternCell[]
}

export interface PatternCard {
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

function addDays(isoDay: string, offset: number): string {
  const date = new Date(isoDay + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

function emptyDay(): DayIndexEntry {
  return { period: null, isStart: false, isEnd: false, observations: [] }
}

/**
 * Derive a Map<YYYY-MM-DD, DayIndexEntry> from periods and observations.
 * Single source of truth for Calendar, DayPanel, and History views.
 */
export function buildDayIndex(
  periods: Period[] = [],
  observations: Observation[] = [],
): Map<string, DayIndexEntry> {
  const map = new Map<string, DayIndexEntry>()
  const ensure = (day: string): DayIndexEntry => {
    let entry = map.get(day)
    if (!entry) {
      entry = emptyDay()
      map.set(day, entry)
    }
    return entry
  }

  for (const period of periods) {
    const end = period.end ?? period.start
    const span = Math.max(0, daysBetween(period.start, end))
    for (let i = 0; i <= span; i++) {
      const day = i === 0 ? period.start : addDays(period.start, i)
      const entry = ensure(day)
      entry.period = period
      if (i === 0) entry.isStart = true
      if (i === span) entry.isEnd = true
    }
  }

  for (const obs of observations) {
    ensure(obs.day).observations.push(obs)
  }

  return map
}

export function getDayState(index: Map<string, DayIndexEntry>, day: string): DayIndexEntry {
  return index.get(day) ?? emptyDay()
}

/**
 * Pure JS mirror of backend/journal.py cycle_summary().
 * Keeps local-only mode identical to synced mode.
 */
export function computeCycleSummary(periods: Period[] = []): Omit<CycleSummary, 'cycle_day'> {
  const recent = periods.slice(0, 7)
  const completed = recent
    .slice(0, 6)
    .filter((p): p is Period & { end: string } => p.end != null)
    .map(p => daysBetween(p.start, p.end) + 1)

  const gaps: number[] = []
  for (let i = 0; i < recent.length - 1; i++) {
    gaps.push(daysBetween(recent[i + 1].start, recent[i].start))
  }

  return {
    last_start: recent[0]?.start ?? null,
    recent_gaps_days: gaps,
    average_duration_days: completed.length
      ? Math.round((completed.reduce((a, b) => a + b, 0) / completed.length) * 10) / 10
      : null,
    duration_sample_size: completed.length,
  }
}

/**
 * Returns up to the 6 newest cycles for horizontal rhythm bars.
 */
export function computeCycleRhythm(periods: Period[] = [], today: string): CycleRhythmRow[] {
  const recent = periods.slice(0, 7)
  const rows: CycleRhythmRow[] = []
  for (let i = 0; i < Math.min(recent.length, 6); i++) {
    const period = recent[i]
    const nextNewer = i > 0 ? recent[i - 1] : null
    const durationDays = period.end ? daysBetween(period.start, period.end) + 1 : 1
    const cycleLengthDays = nextNewer
      ? daysBetween(period.start, nextNewer.start)
      : daysBetween(period.start, today) + 1
    rows.push({
      start: period.start,
      end: period.end ?? null,
      hasKnownEnd: period.end != null,
      durationDays,
      cycleLengthDays: Math.max(durationDays, cycleLengthDays),
      isCurrent: i === 0,
    })
  }
  return rows
}

/**
 * Quiet 1-tap nudge when the latest period has an open start from 3-10 days ago.
 */
export function getOpenPeriodNudge(periods: Period[] = [], today: string): OpenPeriodNudge | null {
  const latest = periods[0]
  if (!latest || latest.end != null) return null
  const elapsed = daysBetween(latest.start, today)
  if (elapsed < 3 || elapsed > 10) return null
  return { period: latest, daysSinceStart: elapsed }
}

/**
 * Honest analytical milestones (Figgie-style progress tied to real data quality).
 */
export function computeUnlockProgress(periods: Period[] = []): UnlockProgress {
  const startsCount = periods.length
  const completedCount = periods.filter(p => p.end != null).length
  return {
    startsCount,
    startsTarget: 4,
    rhythmUnlocked: startsCount >= 4,
    completedCount,
    completedTarget: 3,
    durationUnlocked: completedCount >= 3,
  }
}

/**
 * Group periods and observations newest-first by civil date for History view.
 */
export function groupTimeline(
  periods: Period[] = [],
  observations: Observation[] = [],
  filter: 'all' | 'periods' | 'observations' = 'all',
): TimelineGroup[] {
  const byDay = new Map<string, TimelineGroup>()
  const ensure = (day: string): TimelineGroup => {
    let group = byDay.get(day)
    if (!group) {
      group = { day, periods: [], observations: [] }
      byDay.set(day, group)
    }
    return group
  }

  if (filter === 'all' || filter === 'periods') {
    for (const period of periods) ensure(period.start).periods.push(period)
  }
  if (filter === 'all' || filter === 'observations') {
    for (const obs of observations) ensure(obs.day).observations.push(obs)
  }

  return Array.from(byDay.values()).sort((a, b) => b.day.localeCompare(a.day))
}

/**
 * Convert a Set<YYYY-MM-DD> of checked period days into newest-first
 * { start, end? } intervals (single-day runs omit `end`).
 */
export function daysSetToPeriods(daySet: Iterable<string>): Period[] {
  const sorted = Array.from(daySet).sort()
  const intervals: Period[] = []
  for (const day of sorted) {
    const prev = intervals[intervals.length - 1]
    if (prev && daysBetween(prev.end ?? prev.start, day) === 1) {
      prev.end = day
    } else {
      intervals.push({ start: day })
    }
  }
  return intervals.reverse()
}

/**
 * Expand periods into a Set<YYYY-MM-DD> of all recorded period days.
 */
export function periodsToDaySet(periods: Period[] = []): Set<string> {
  const set = new Set<string>()
  for (const period of periods) {
    const end = period.end ?? period.start
    const span = Math.max(0, daysBetween(period.start, end))
    for (let i = 0; i <= span; i++) {
      set.add(i === 0 ? period.start : addDays(period.start, i))
    }
  }
  return set
}

/**
 * Pure visual guide showing dotted continuation days for:
 * 1) A start without an end shorter than expectedLength (e.g. tapping Dec 2 lights up Dec 3-6),
 *    stopping before any later logged period.
 * 2) Optionally, the next calendar-estimated period window when showNextPeriod is true.
 * Never persisted as recorded period days.
 */
export function computeProjectedContinuationDays(
  periods: Period[] = [],
  summary: Partial<CycleSummary> | null | undefined,
  today: string,
  { showNextPeriod = false, onlyRecent = false }: { showNextPeriod?: boolean; onlyRecent?: boolean } = {},
): ProjectedContinuation {
  const isPersonal = Boolean(summary?.average_duration_days)
  const expectedLength = isPersonal
    ? Math.max(1, Math.round(summary!.average_duration_days!))
    : 5
  const days = new Set<string>()
  if (!periods.length) return { days, expectedLength, isPersonal }

  const logged = periodsToDaySet(periods)
  const targets = onlyRecent ? periods.slice(0, 1) : periods

  for (const period of targets) {
    if (period.end) continue
    if (onlyRecent) {
      const daysSinceStart = daysBetween(period.start, today)
      if (daysSinceStart < 0 || daysSinceStart >= expectedLength) continue
    }
    const recordedSpan = period.end ? daysBetween(period.start, period.end) + 1 : 1
    if (recordedSpan >= expectedLength) continue
    for (let i = 1; i < expectedLength; i++) {
      const candidate = addDays(period.start, i)
      if (!logged.has(candidate)) {
        days.add(candidate)
      }
    }
  }

  if (showNextPeriod) {
    const est = computeCycleEstimates(periods, today)
    if (est?.nextPeriodStart && est.nextPeriodStart >= today) {
      for (let i = 0; i < expectedLength; i++) {
        const candidate = addDays(est.nextPeriodStart, i)
        if (!logged.has(candidate)) {
          days.add(candidate)
        }
      }
    }
  }

  return { days, expectedLength, isPersonal }
}

/**
 * Compute descriptive My cycles metrics, dot-strip rows, and trend points.
 * Uses general reference ranges (21-35d cycle, 2-7d flow, <=7d spread); not diagnostic.
 */
export function computeCycleInsights(periods: Period[] = [], today: string): CycleInsights {
  const rhythm = computeCycleRhythm(periods, today)
  const completedCycles = rhythm.filter(r => !r.isCurrent)

  const prevCycle = completedCycles[0] ?? null
  const previousCycleLength: CycleLengthMetric | null = prevCycle
    ? {
        days: prevCycle.cycleLengthDays,
        status: prevCycle.cycleLengthDays >= 21 && prevCycle.cycleLengthDays <= 35 ? 'typical' : 'outside',
      }
    : null

  const latestWithEnd = periods.find((p): p is Period & { end: string } => p.end != null)
  const previousPeriodLength: CycleLengthMetric | null = latestWithEnd
    ? (() => {
        const d = daysBetween(latestWithEnd.start, latestWithEnd.end) + 1
        return { days: d, status: d >= 2 && d <= 7 ? 'typical' : 'outside' }
      })()
    : null

  let variation: CycleVariationMetric | null = null
  if (completedCycles.length >= 2) {
    const lengths = completedCycles.map(c => c.cycleLengthDays)
    const min = Math.min(...lengths)
    const max = Math.max(...lengths)
    const spread = max - min
    variation = {
      min,
      max,
      spread,
      status: spread <= 7 ? 'regular' : 'variable',
    }
  }

  const historyRows: CycleHistoryRow[] = rhythm.slice(0, 4).map((row, idx) => {
    const nextStart = idx > 0 ? rhythm[idx - 1].start : null
    const cycleEnd = nextStart ? addDays(nextStart, -1) : today
    return {
      ...row,
      cycleEnd,
    }
  })

  const trendPoints: CycleTrendPoint[] = completedCycles
    .slice(0, 6)
    .reverse()
    .map(c => ({
      start: c.start,
      days: c.cycleLengthDays,
      outside: c.cycleLengthDays < 21 || c.cycleLengthDays > 35,
    }))

  return {
    previousCycleLength,
    previousPeriodLength,
    variation,
    historyRows,
    trendPoints,
  }
}

function medianRoundedUp(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const med = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return Math.floor(med + 0.5)
}

/**
 * Plausible calendar-method fertile window & ovulation inside a cycle of length >= 21d.
 * Ovulation ~14 days before cycle end; fertile window = ovulation - 5d .. ovulation + 1d.
 */
export function getCycleFertileWindow(start: string, cycleLengthDays: number): CycleFertileWindow | null {
  if (!start || cycleLengthDays < 21) return null
  const ovulationIdx = cycleLengthDays - 14
  const fertileStartIdx = Math.max(0, ovulationIdx - 5)
  const fertileEndIdx = Math.min(cycleLengthDays - 1, ovulationIdx + 1)
  return {
    ovulationIdx,
    fertileStartIdx,
    fertileEndIdx,
    ovulationDay: addDays(start, ovulationIdx),
    fertileStart: addDays(start, fertileStartIdx),
    fertileEnd: addDays(start, fertileEndIdx),
  }
}

/**
 * Calendar-method estimates for the current cycle: next period start,
 * plausible ovulation day, and plausible fertile window. Never persisted.
 */
export function computeCycleEstimates(periods: Period[] = [], today: string): CycleEstimates | null {
  if (!periods.length) return null
  const gaps: number[] = []
  for (let i = 0; i < Math.min(periods.length - 1, 6); i++) {
    gaps.push(daysBetween(periods[i + 1].start, periods[i].start))
  }
  const isPersonal = gaps.length > 0
  const typicalLength = isPersonal ? Math.max(21, medianRoundedUp(gaps)) : 28

  const latestStart = periods[0].start
  const nextPeriodStart = addDays(latestStart, typicalLength)
  const daysUntilNextPeriod = daysBetween(today, nextPeriodStart)
  const window = getCycleFertileWindow(latestStart, typicalLength)
  const daysUntilOvulation = window ? daysBetween(today, window.ovulationDay) : null
  const inFertileWindow = window ? today >= window.fertileStart && today <= window.fertileEnd : false

  return {
    isPersonal,
    typicalLength,
    nextPeriodStart,
    daysUntilNextPeriod,
    ovulationDay: window?.ovulationDay ?? null,
    daysUntilOvulation,
    fertileStart: window?.fertileStart ?? null,
    fertileEnd: window?.fertileEnd ?? null,
    inFertileWindow,
  }
}

/**
 * Fine-grained analytics for the Insights tab:
 * - Median/min/max cycle stats
 * - Top symptoms with typical cycle day range
 * - Basal body temperature series (oldest -> newest)
 * - Plain-text appointment summary for 1-click clipboard copy
 */
export function computeFineGrainedInsights(
  periods: Period[] = [],
  observations: Observation[] = [],
  today: string,
): FineGrainedInsights {
  const gaps: number[] = []
  for (let i = 0; i < Math.min(periods.length - 1, 12); i++) {
    gaps.push(daysBetween(periods[i + 1].start, periods[i].start))
  }
  const medianCycle = gaps.length ? medianRoundedUp(gaps) : null
  const minCycle = gaps.length ? Math.min(...gaps) : null
  const maxCycle = gaps.length ? Math.max(...gaps) : null
  const spread = gaps.length >= 2 && maxCycle != null && minCycle != null ? maxCycle - minCycle : null

  // Sort periods oldest-first for fast cycle-day lookup per observation
  const oldestFirst = [...periods].sort((a, b) => a.start.localeCompare(b.start))
  function cycleDayFor(day: string): number | null {
    let start: string | null = null
    for (const p of oldestFirst) {
      if (p.start <= day) start = p.start
      else break
    }
    return start ? daysBetween(start, day) + 1 : null
  }

  const byKind = new Map<string, { kind: string; count: number; cycleDays: number[] }>()
  const bbtSeries: BbtPoint[] = []
  for (const obs of observations) {
    if (isClotKind(obs.kind)) continue
    if (obs.kind === 'bbt_c' && obs.value != null) {
      bbtSeries.push({ day: obs.day, value: obs.value, cycleDay: cycleDayFor(obs.day) })
      continue
    }
    let entry = byKind.get(obs.kind)
    if (!entry) {
      entry = { kind: obs.kind, count: 0, cycleDays: [] }
      byKind.set(obs.kind, entry)
    }
    entry.count += 1
    const cd = cycleDayFor(obs.day)
    if (cd != null && cd <= 45) entry.cycleDays.push(cd)
  }

  const topSymptoms: TopSymptomInsight[] = Array.from(byKind.values())
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind))
    .slice(0, 8)
    .map(item => {
      let typicalDay: string | null = null
      if (item.cycleDays.length > 0) {
        const med = medianRoundedUp(item.cycleDays)
        const min = Math.min(...item.cycleDays)
        const max = Math.max(...item.cycleDays)
        typicalDay = min === max ? `Day ${med}` : `Days ${min}–${max} (med ${med})`
      }
      return { kind: item.kind, count: item.count, typicalDay }
    })

  bbtSeries.sort((a, b) => a.day.localeCompare(b.day))
  const recentBbt = bbtSeries.slice(-14)
  const avgBbt = recentBbt.length
    ? Math.round((recentBbt.reduce((s, x) => s + x.value, 0) / recentBbt.length) * 100) / 100
    : null

  const completed = periods.filter((p): p is Period & { end: string } => p.end != null).slice(0, 12)
  const avgDuration = completed.length
    ? Math.round(
        (completed.reduce((s, p) => s + daysBetween(p.start, p.end) + 1, 0) / completed.length) * 10,
      ) / 10
    : null

  const summaryLines = [
    `Eile Cycle Summary (as of ${today})`,
    `Last period start: ${periods[0]?.start ?? 'None logged'}`,
    medianCycle != null
      ? `Typical cycle length: ${medianCycle} days (range ${minCycle}–${maxCycle}d across ${gaps.length} ${gaps.length === 1 ? 'cycle' : 'cycles'})`
      : 'Typical cycle length: Not enough history yet',
    avgDuration != null
      ? `Average period duration: ${avgDuration} days (${completed.length} ${completed.length === 1 ? 'period with an end date' : 'periods with end dates'})`
      : 'Average period duration: No end dates logged yet',
    topSymptoms.length
      ? `Most logged symptoms: ${topSymptoms
          .slice(0, 5)
          .map(s => `${observationLabels[s.kind] ?? s.kind} (${s.count}x${s.typicalDay ? ', ' + s.typicalDay : ''})`)
          .join('; ')}`
      : 'Symptoms logged: None',
  ]

  return {
    medianCycle,
    minCycle,
    maxCycle,
    spread,
    gapsCount: gaps.length,
    avgDuration,
    durationSampleSize: completed.length,
    topSymptoms,
    recentBbt,
    avgBbt,
    appointmentSummaryText: summaryLines.join('\n'),
  }
}

/**
 * Derive current cycle phase name, visual tone, cycle progress (0..1),
 * and energy label (preferring today's logged energy over typical phase tendency).
 */
export function computeCurrentPhase(
  periods: Period[] = [],
  todayObservations: Observation[] = [],
  today: string,
  showEstimates = true,
): CurrentPhaseInfo {
  const loggedHigh = todayObservations.some(o => o.kind === 'energy_high')
  const loggedLow = todayObservations.some(o => o.kind === 'energy_low' || o.kind === 'fatigue')
  const bbt = todayObservations.find(o => o.kind === 'bbt_c' && o.value != null)?.value ?? null
  const loggedEnergy = loggedHigh ? 'High energy (logged)' : loggedLow ? 'Low energy (logged)' : null

  if (!periods.length) {
    return {
      name: 'Start tracking',
      tone: 'neutral',
      energy: loggedEnergy ?? 'Log a period to see phase',
      bbt,
      cycleDay: null,
      typicalLength: 28,
      progress: 0,
      isEstimate: false,
    }
  }

  const latest = periods[0]
  const cycleDay = daysBetween(latest.start, today) + 1
  const est = computeCycleEstimates(periods, today)
  const typicalLength = est?.typicalLength ?? 28
  const progress = Math.min(1, Math.max(0.04, cycleDay / typicalLength))

  const latestEnd = latest.end ?? latest.start
  const onPeriod = latest.start <= today && latestEnd >= today
  const likelyMenstrual = onPeriod || (!latest.end && cycleDay <= 5)

  if (likelyMenstrual) {
    return {
      name: 'Menstrual phase',
      tone: 'rose',
      energy: loggedEnergy ?? 'Lower energy · Rest & recharge',
      bbt,
      cycleDay,
      typicalLength,
      progress,
      isEstimate: false,
    }
  }

  if (showEstimates && est?.inFertileWindow) {
    return {
      name: est.daysUntilOvulation === 0 ? 'Ovulation window' : 'Ovulatory phase',
      tone: 'teal',
      energy: loggedEnergy ?? 'Peak energy · High focus',
      bbt,
      cycleDay,
      typicalLength,
      progress,
      isEstimate: true,
    }
  }

  const pastOvulation = est?.ovulationDay ? today > est.ovulationDay : cycleDay > Math.round(typicalLength / 2)
  if (pastOvulation) {
    return {
      name: 'Luteal phase',
      tone: 'amber',
      energy: loggedEnergy ?? 'Steady → winding down',
      bbt,
      cycleDay,
      typicalLength,
      progress,
      isEstimate: true,
    }
  }

  return {
    name: 'Follicular phase',
    tone: 'sage',
    energy: loggedEnergy ?? 'Rising energy',
    bbt,
    cycleDay,
    typicalLength,
    progress,
    isEstimate: true,
  }
}

const PATTERN_CATEGORIES = new Set(['symptoms', 'mood', 'energy', 'digestion'])

function formatShortUtc(isoDay: string): string {
  return new Date(isoDay + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

/**
 * Compute up to 8 personal symptom & mood pattern cards aligned across up to 4 recent cycles.
 * Strictly descriptive and local-only: distinguishes logged symptom, other logged day, and unlogged gap.
 */
export function computePatternCards(
  periods: Period[] = [],
  observations: Observation[] = [],
  today: string,
  showEstimates = true,
  catalog: CatalogCategory[] = DEFAULT_CATALOG,
): PatternCard[] {
  if (!periods.length || !observations.length) return []

  // Map eligible observation kinds -> { label, categoryId }
  const kindInfo = new Map<string, { label: string; categoryId: string }>()
  for (const cat of catalog) {
    if (!PATTERN_CATEGORIES.has(cat.id)) continue
    for (const item of cat.items) {
      kindInfo.set(item.kind, { label: item.label, categoryId: cat.id })
    }
  }
  if (!kindInfo.size) return []

  const est = showEstimates ? computeCycleEstimates(periods, today) : null
  const periodDays = periodsToDaySet(periods)

  // Build newest-first cycle descriptors
  const allCycles = periods.map((period, idx) => {
    const nextNewer = idx > 0 ? periods[idx - 1] : null
    const durationDays = period.end ? daysBetween(period.start, period.end) + 1 : 1
    const cycleLengthDays = nextNewer
      ? daysBetween(period.start, nextNewer.start)
      : Math.max(1, daysBetween(period.start, today) + 1)
    const cycleEnd = nextNewer ? addDays(nextNewer.start, -1) : today
    const isCurrent = idx === 0
    const fertile = showEstimates
      ? isCurrent
        ? getCycleFertileWindow(period.start, est?.typicalLength ?? 28)
        : getCycleFertileWindow(period.start, cycleLengthDays)
      : null
    return {
      start: period.start,
      durationDays,
      cycleLengthDays: Math.max(durationDays, cycleLengthDays),
      cycleEnd,
      isCurrent,
      fertile,
    }
  })

  const recentCycles = allCycles.slice(0, 4)
  const recentStarts = new Set(recentCycles.map(c => c.start))
  const loggedDays = new Set(observations.map(o => o.day))

  // Oldest-first for finding which cycle owns an observation date
  const oldestCycles = [...allCycles].reverse()
  function findCycleFor(day: string) {
    let found: (typeof allCycles)[number] | null = null
    for (const c of oldestCycles) {
      if (c.start <= day) found = c
      else break
    }
    if (!found || day > found.cycleEnd) return null
    return found
  }

  interface PatternBucket {
    kind: string
    label: string
    categoryId: string
    daysSet: Set<string>
    latestDay: string
    cycleDays: number[]
    recentMatchedStarts: Set<string>
    recentFertileStarts: Set<string>
  }

  const byKind = new Map<string, PatternBucket>()
  for (const obs of observations) {
    const info = kindInfo.get(obs.kind)
    if (!info) continue
    let bucket = byKind.get(obs.kind)
    if (!bucket) {
      bucket = {
        kind: obs.kind,
        label: info.label,
        categoryId: info.categoryId,
        daysSet: new Set(),
        latestDay: obs.day,
        cycleDays: [],
        recentMatchedStarts: new Set(),
        recentFertileStarts: new Set(),
      }
      byKind.set(obs.kind, bucket)
    }
    if (bucket.daysSet.has(obs.day)) continue
    bucket.daysSet.add(obs.day)
    if (obs.day > bucket.latestDay) bucket.latestDay = obs.day

    const cycle = findCycleFor(obs.day)
    if (cycle) {
      const cd = daysBetween(cycle.start, obs.day) + 1
      if (cd >= 1 && cd <= 60) bucket.cycleDays.push(cd)
      if (recentStarts.has(cycle.start)) {
        bucket.recentMatchedStarts.add(cycle.start)
        if (
          showEstimates &&
          cycle.fertile &&
          obs.day >= cycle.fertile.fertileStart &&
          obs.day <= cycle.fertile.fertileEnd
        ) {
          bucket.recentFertileStarts.add(cycle.start)
        }
      }
    }
  }

  const ranked = Array.from(byKind.values())
    .sort((a, b) =>
      b.daysSet.size - a.daysSet.size ||
      b.latestDay.localeCompare(a.latestDay) ||
      a.kind.localeCompare(b.kind),
    )
    .slice(0, 8)

  const totalCycles = recentCycles.length

  return ranked.map(item => {
    const count = item.daysSet.size
    const cyclesMatched = item.recentMatchedStarts.size
    const typicalCycleDay = item.cycleDays.length ? medianRoundedUp(item.cycleDays) : 1

    const fertileCluster =
      showEstimates &&
      cyclesMatched >= 2 &&
      item.recentFertileStarts.size >= Math.max(2, Math.ceil(cyclesMatched * 0.6))

    let anchorLabel: string
    if (fertileCluster) {
      anchorLabel = 'Est. ovulation'
    } else if (typicalCycleDay <= 5) {
      anchorLabel = 'Period start'
    } else {
      anchorLabel = `Cycle day ${typicalCycleDay}`
    }

    let summary: string
    if (cyclesMatched >= 2) {
      if (fertileCluster) {
        summary = `Often logged during your est. fertile window (${item.recentFertileStarts.size} of ${totalCycles} recent ${totalCycles === 1 ? 'cycle' : 'cycles'}).`
      } else if (typicalCycleDay <= 5) {
        summary = `Logged around period start (Cycle Day ${typicalCycleDay}) in ${cyclesMatched} of your last ${totalCycles} cycles.`
      } else {
        summary = `Logged around Cycle Day ${typicalCycleDay} in ${cyclesMatched} of your last ${totalCycles} cycles.`
      }
    } else if (cyclesMatched === 1) {
      summary = `Logged on Cycle Day ${typicalCycleDay}. Log across more cycles to see if it repeats.`
    } else {
      summary = `Logged ${count} ${count === 1 ? 'time' : 'times'} in earlier history. Log in recent cycles to spot repeating timing.`
    }

    const rows: PatternRow[] = recentCycles.map(cycle => {
      let windowStart: number
      if (fertileCluster && cycle.fertile) {
        windowStart = Math.max(1, cycle.fertile.ovulationIdx + 1 - 4)
      } else if (typicalCycleDay <= 5) {
        windowStart = 1
      } else {
        windowStart = Math.max(1, typicalCycleDay - 4)
      }

      const cells: PatternCell[] = Array.from({ length: 9 }, (_, offset) => {
        const cycleDay = windowStart + offset
        const day = addDays(cycle.start, cycleDay - 1)
        const inBounds = day >= cycle.start && day <= cycle.cycleEnd && day <= today
        const isPeriod = inBounds && (periodDays.has(day) || cycleDay <= cycle.durationDays)
        const isOvulation = Boolean(showEstimates && cycle.fertile && cycleDay - 1 === cycle.fertile.ovulationIdx)
        const isFertile = Boolean(
          showEstimates &&
            cycle.fertile &&
            cycleDay - 1 >= cycle.fertile.fertileStartIdx &&
            cycleDay - 1 <= cycle.fertile.fertileEndIdx,
        )
        const hasMatch = inBounds && item.daysSet.has(day)
        const hasOtherLog = inBounds && !hasMatch && loggedDays.has(day)
        const isUnlogged = inBounds && !hasMatch && !hasOtherLog
        return {
          day,
          cycleDay,
          inBounds,
          isPeriod,
          isFertile,
          isOvulation,
          hasMatch,
          hasOtherLog,
          isUnlogged,
        }
      })

      return {
        start: cycle.start,
        label: cycle.isCurrent ? 'Current cycle' : `${cycle.cycleLengthDays} days`,
        subtitle: cycle.isCurrent
          ? `Started ${formatShortUtc(cycle.start)}`
          : `${formatShortUtc(cycle.start)} – ${formatShortUtc(cycle.cycleEnd)}`,
        isCurrent: cycle.isCurrent,
        cells,
      }
    })

    return {
      kind: item.kind,
      label: item.label,
      categoryId: item.categoryId,
      count,
      cyclesMatched,
      totalCycles,
      anchorLabel,
      summary,
      rows,
    }
  })
}
