import { daysBetween, today, validDate, validate, validateObservations } from './dates'
import { computeCycleSummary } from './dayIndex'
import { DEFAULT_CATALOG, DEFAULT_ENABLED_CATEGORIES, VALID_CATEGORY_IDS } from './catalog'
import type { CatalogCategory, CycleSummary, Observation, Period } from './types'

const recordsKey = 'orbit.periods.v1'
const observationsKey = 'eile.observations.v1'
const notesKey = 'eile.notes.v1'
export const categoriesKey = 'eile.categories.v1'
export const estimatesKey = 'eile.estimates.v1'
const daysKey = 'eile.retention.days'
const MAX_NOTE_LENGTH = 280

export interface LocalHistory {
  periods: Period[]
  observations: Observation[]
  notes: Record<string, string>
  summary: Omit<CycleSummary, 'cycle_day'>
  catalog: CatalogCategory[]
  enabledCategories: string[]
  days: number
  date: string
  snapshot: string | null
  obsSnapshot: string | null
  error?: undefined
}

export interface LocalHistoryError {
  error: string
}

export type ReadHistoryResult = LocalHistory | LocalHistoryError

export interface LocalJournalExport {
  version: number
  periods: Period[]
  observations: Observation[]
  notes?: Record<string, string>
}

function sanitizeNotes(
  raw: unknown,
  date: string | null = null,
  days = 0,
): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const cleaned: Record<string, string> = {}
  for (const [day, text] of Object.entries(raw as Record<string, unknown>)) {
    if (!validDate(day) || typeof text !== 'string') continue
    if (date && day > date) continue
    if (days && date && daysBetween(day, date) > days) continue
    const trimmed = text.trim().slice(0, MAX_NOTE_LENGTH)
    if (trimmed) cleaned[day] = trimmed
  }
  return cleaned
}

function readAllNotes(): Record<string, string> {
  try {
    const raw = localStorage.getItem(notesKey)
    if (!raw) return {}
    return sanitizeNotes(JSON.parse(raw))
  } catch {
    return {}
  }
}

function writeAllNotes(notes: Record<string, string>): void {
  if (Object.keys(notes).length > 0) {
    localStorage.setItem(notesKey, JSON.stringify(notes))
  } else {
    localStorage.removeItem(notesKey)
  }
}

export function readNote(day: string): string {
  return readAllNotes()[day] ?? ''
}

export function saveNote(day: string, text: string): string {
  if (!validDate(day)) throw Error('Check the note date format.')
  const notes = readAllNotes()
  const trimmed = typeof text === 'string' ? text.trim().slice(0, MAX_NOTE_LENGTH) : ''
  if (trimmed) notes[day] = trimmed
  else delete notes[day]
  writeAllNotes(notes)
  return trimmed
}

export function readShowEstimates(): boolean {
  try {
    return localStorage.getItem(estimatesKey) !== 'false'
  } catch {
    return true
  }
}

export function saveShowEstimates(enabled: boolean): boolean {
  localStorage.setItem(estimatesKey, enabled ? 'true' : 'false')
  return enabled
}

function readEnabledCategories(): string[] {
  try {
    const raw = localStorage.getItem(categoriesKey)
    if (!raw) return DEFAULT_ENABLED_CATEGORIES
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return DEFAULT_ENABLED_CATEGORIES
    return parsed.filter((id): id is string => typeof id === 'string' && VALID_CATEGORY_IDS.has(id))
  } catch {
    return DEFAULT_ENABLED_CATEGORIES
  }
}

export function readHistory(): ReadHistoryResult {
  try {
    const date = today()
    const setting = localStorage.getItem(daysKey) ?? '0'
    if (!['0', '30', '90', '365'].includes(setting)) throw Error('Unknown retention setting.')
    const days = Number(setting)

    let snapshot = localStorage.getItem(recordsKey)
    const stored: unknown[] = JSON.parse(snapshot ?? '[]')
    const periods = validate(stored, date, days)
    if (periods.length < stored.length) {
      snapshot = JSON.stringify(periods)
      localStorage.setItem(recordsKey, snapshot)
    }

    let obsSnapshot = localStorage.getItem(observationsKey)
    const storedObs: unknown[] = JSON.parse(obsSnapshot ?? '[]')
    const observations = validateObservations(storedObs, date, days)
    if (observations.length < storedObs.length) {
      obsSnapshot = JSON.stringify(observations)
      localStorage.setItem(observationsKey, obsSnapshot)
    }

    const rawNotes = localStorage.getItem(notesKey)
    const parsedNotes: Record<string, unknown> = rawNotes ? JSON.parse(rawNotes) : {}
    const notes = sanitizeNotes(parsedNotes, date, days)
    if (rawNotes && Object.keys(notes).length < Object.keys(parsedNotes ?? {}).length) {
      writeAllNotes(notes)
    }

    const summary = computeCycleSummary(periods)
    const enabledCategories = readEnabledCategories()
    return {
      periods,
      observations,
      notes,
      summary,
      catalog: DEFAULT_CATALOG,
      enabledCategories,
      days,
      date,
      snapshot,
      obsSnapshot,
    }
  } catch {
    return { error: 'Could not read your dates. Check browser storage and reload.' }
  }
}

export function checkForChanges(history: Pick<LocalHistory, 'snapshot' | 'obsSnapshot' | 'days'>): void {
  if (
    localStorage.getItem(recordsKey) !== history.snapshot ||
    localStorage.getItem(observationsKey) !== history.obsSnapshot ||
    (localStorage.getItem(daysKey) ?? '0') !== String(history.days)
  ) {
    throw Error('Data changed in another tab. Reload before editing.')
  }
}

export function save(
  history: Pick<LocalHistory, 'snapshot' | 'obsSnapshot' | 'days' | 'observations'>,
  nextPeriods: Period[],
  nextObservations: Observation[] = history.observations ?? [],
  nextNotes?: Record<string, string>,
): void {
  const now = today()
  const records = validate(nextPeriods, now, history.days)
  if (records.length !== nextPeriods.length)
    throw Error('Older dates would expire. Change auto-delete first.')
  const obs = validateObservations(nextObservations, now, history.days)
  if (obs.length !== nextObservations.length)
    throw Error('Older observations would expire. Change auto-delete first.')
  checkForChanges(history)
  localStorage.setItem(recordsKey, JSON.stringify(records))
  localStorage.setItem(observationsKey, JSON.stringify(obs))
  if (nextNotes !== undefined) {
    writeAllNotes(sanitizeNotes(nextNotes, now, history.days))
  }
}

// Setup only appends the first start. Leave observations and notes untouched.
export function saveInitialStart(history: Pick<LocalHistory, 'snapshot' | 'obsSnapshot' | 'days' | 'periods'>, start: string) {
  checkForChanges(history)
  if (history.periods.length) throw Error('A period is already recorded.')
  const periods = validate([{ start }], today(), history.days)
  if (!periods.length) throw Error('This date falls outside your auto-delete window.')
  localStorage.setItem(recordsKey, JSON.stringify(periods))
}

export function saveObservations(
  history: Pick<LocalHistory, 'snapshot' | 'obsSnapshot' | 'days'>,
  nextObservations: Observation[],
): void {
  const now = today()
  const obs = validateObservations(nextObservations, now, history.days)
  if (obs.length !== nextObservations.length)
    throw Error('Older observations would expire. Change auto-delete first.')
  checkForChanges(history)
  localStorage.setItem(observationsKey, JSON.stringify(obs))
}

export function saveLocalCategories(categories: string[]): string[] {
  const cleaned = categories.filter(id => VALID_CATEGORY_IDS.has(id))
  localStorage.setItem(categoriesKey, JSON.stringify(cleaned))
  return cleaned
}

export function applyRetention(
  history: Pick<LocalHistory, 'snapshot' | 'obsSnapshot' | 'days'>,
  days: number,
): boolean {
  checkForChanges(history)
  localStorage.setItem(daysKey, String(days))
  return true
}

export function wipe(history: Pick<LocalHistory, 'snapshot' | 'obsSnapshot' | 'days'>): boolean {
  checkForChanges(history)
  localStorage.removeItem(recordsKey)
  localStorage.removeItem(observationsKey)
  localStorage.removeItem(notesKey)
  return true
}

export interface LocalVaultData {
  periods: Period[]
  observations: Observation[]
  notes: Record<string, string>
  enabledCategories?: string[]
  showEstimates?: boolean
  retentionDays?: number
}

/**
 * Atomically replace local journal data and settings from an applied encrypted vault snapshot.
 */
export function writeLocalVaultData(data: LocalVaultData): void {
  const now = today()
  const retentionDays =
    typeof data.retentionDays === 'number' && [0, 30, 90, 365].includes(data.retentionDays)
      ? data.retentionDays
      : Number(localStorage.getItem(daysKey) ?? '0')
  const safeDays = [0, 30, 90, 365].includes(retentionDays) ? retentionDays : 0

  const safePeriods = validate(data.periods, now, safeDays)
  const safeObservations = validateObservations(data.observations, now, safeDays)
  const safeNotes = sanitizeNotes(data.notes, now, safeDays)

  localStorage.setItem(daysKey, String(safeDays))
  localStorage.setItem(recordsKey, JSON.stringify(safePeriods))
  localStorage.setItem(observationsKey, JSON.stringify(safeObservations))
  writeAllNotes(safeNotes)

  if (Array.isArray(data.enabledCategories)) {
    saveLocalCategories(data.enabledCategories)
  }
  if (typeof data.showEstimates === 'boolean') {
    saveShowEstimates(data.showEstimates)
  }
}

export function localJournalFile(): LocalJournalExport | Period[] {
  const periods: Period[] = JSON.parse(localStorage.getItem(recordsKey) ?? '[]')
  const observations: Observation[] = JSON.parse(localStorage.getItem(observationsKey) ?? '[]')
  const notes = readAllNotes()
  const hasNotes = Object.keys(notes).length > 0
  if (observations.length > 0 || hasNotes) {
    return hasNotes ? { version: 1, periods, observations, notes } : { version: 1, periods, observations }
  }
  return periods
}

export function download(data: unknown, filename = 'eile.json'): void {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
