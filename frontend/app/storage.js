import { daysBetween, today, validDate, validate, validateObservations } from './dates.js'
import { computeCycleSummary } from './dayIndex.js'
import { DEFAULT_CATALOG, DEFAULT_ENABLED_CATEGORIES, VALID_CATEGORY_IDS } from './catalog.js'

const recordsKey = 'orbit.periods.v1'
const observationsKey = 'eile.observations.v1'
const notesKey = 'eile.notes.v1'
const categoriesKey = 'eile.categories.v1'
const estimatesKey = 'eile.estimates.v1'
const daysKey = 'eile.retention.days'
const MAX_NOTE_LENGTH = 280

function sanitizeNotes(raw, date = null, days = 0) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const cleaned = {}
  for (const [day, text] of Object.entries(raw)) {
    if (!validDate(day) || typeof text !== 'string') continue
    if (date && day > date) continue
    if (days && date && daysBetween(day, date) > days) continue
    const trimmed = text.trim().slice(0, MAX_NOTE_LENGTH)
    if (trimmed) cleaned[day] = trimmed
  }
  return cleaned
}

function readAllNotes() {
  try {
    const raw = localStorage.getItem(notesKey)
    if (!raw) return {}
    return sanitizeNotes(JSON.parse(raw))
  } catch {
    return {}
  }
}

function writeAllNotes(notes) {
  if (Object.keys(notes).length > 0) {
    localStorage.setItem(notesKey, JSON.stringify(notes))
  } else {
    localStorage.removeItem(notesKey)
  }
}

export function readNote(day) {
  return readAllNotes()[day] ?? ''
}

export function saveNote(day, text) {
  if (!validDate(day)) throw Error('Check the note date format.')
  const notes = readAllNotes()
  const trimmed = typeof text === 'string' ? text.trim().slice(0, MAX_NOTE_LENGTH) : ''
  if (trimmed) notes[day] = trimmed
  else delete notes[day]
  writeAllNotes(notes)
  return trimmed
}

export function readShowEstimates() {
  try {
    return localStorage.getItem(estimatesKey) !== 'false'
  } catch {
    return true
  }
}

export function saveShowEstimates(enabled) {
  localStorage.setItem(estimatesKey, enabled ? 'true' : 'false')
  return enabled
}

function readEnabledCategories() {
  try {
    const raw = localStorage.getItem(categoriesKey)
    if (!raw) return DEFAULT_ENABLED_CATEGORIES
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return DEFAULT_ENABLED_CATEGORIES
    return parsed.filter(id => VALID_CATEGORY_IDS.has(id))
  } catch {
    return DEFAULT_ENABLED_CATEGORIES
  }
}

export function readHistory() {
  try {
    const date = today()
    const setting = localStorage.getItem(daysKey) ?? '0'
    if (!['0', '30', '90', '365'].includes(setting)) throw Error('Unknown retention setting.')
    const days = Number(setting)

    let snapshot = localStorage.getItem(recordsKey)
    const stored = JSON.parse(snapshot ?? '[]')
    const periods = validate(stored, date, days)
    if (periods.length < stored.length) {
      snapshot = JSON.stringify(periods)
      localStorage.setItem(recordsKey, snapshot)
    }

    let obsSnapshot = localStorage.getItem(observationsKey)
    const storedObs = JSON.parse(obsSnapshot ?? '[]')
    const observations = validateObservations(storedObs, date, days)
    if (observations.length < storedObs.length) {
      obsSnapshot = JSON.stringify(observations)
      localStorage.setItem(observationsKey, obsSnapshot)
    }

    const rawNotes = localStorage.getItem(notesKey)
    const parsedNotes = rawNotes ? JSON.parse(rawNotes) : {}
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

function checkForChanges(history) {
  if (
    localStorage.getItem(recordsKey) !== history.snapshot ||
    localStorage.getItem(observationsKey) !== history.obsSnapshot ||
    (localStorage.getItem(daysKey) ?? '0') !== String(history.days)
  ) {
    throw Error('Data changed in another tab. Reload before editing.')
  }
}

export function save(history, nextPeriods, nextObservations = history.observations ?? [], nextNotes) {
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

export function saveObservations(history, nextObservations) {
  const now = today()
  const obs = validateObservations(nextObservations, now, history.days)
  if (obs.length !== nextObservations.length)
    throw Error('Older observations would expire. Change auto-delete first.')
  checkForChanges(history)
  localStorage.setItem(observationsKey, JSON.stringify(obs))
}

export function saveLocalCategories(categories) {
  const cleaned = categories.filter(id => VALID_CATEGORY_IDS.has(id))
  localStorage.setItem(categoriesKey, JSON.stringify(cleaned))
  return cleaned
}

export function applyRetention(history, days) {
  checkForChanges(history)
  localStorage.setItem(daysKey, String(days))
  return true
}

export function wipe(history) {
  checkForChanges(history)
  localStorage.removeItem(recordsKey)
  localStorage.removeItem(observationsKey)
  localStorage.removeItem(notesKey)
  return true
}

export function localJournalFile() {
  const periods = JSON.parse(localStorage.getItem(recordsKey) ?? '[]')
  const observations = JSON.parse(localStorage.getItem(observationsKey) ?? '[]')
  const notes = readAllNotes()
  const hasNotes = Object.keys(notes).length > 0
  if (observations.length > 0 || hasNotes) {
    return hasNotes ? { version: 1, periods, observations, notes } : { version: 1, periods, observations }
  }
  return periods
}

export function download(data, filename = 'eile.json') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
