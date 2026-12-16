import { today, validate, validateObservations } from './dates.js'
import { computeCycleSummary } from './dayIndex.js'
import { DEFAULT_CATALOG, DEFAULT_ENABLED_CATEGORIES, VALID_CATEGORY_IDS } from './catalog.js'

const recordsKey = 'orbit.periods.v1'
const observationsKey = 'eile.observations.v1'
const categoriesKey = 'eile.categories.v1'
const estimatesKey = 'eile.estimates.v1'
const daysKey = 'eile.retention.days'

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

    const summary = computeCycleSummary(periods)
    const enabledCategories = readEnabledCategories()
    return {
      periods,
      observations,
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

export function save(history, nextPeriods, nextObservations = history.observations ?? []) {
  const now = today()
  const records = validate(nextPeriods, now, history.days)
  if (records.length !== nextPeriods.length)
    throw Error('Older dates would expire. Change auto-delete first.')
  const notes = validateObservations(nextObservations, now, history.days)
  if (notes.length !== nextObservations.length)
    throw Error('Older observations would expire. Change auto-delete first.')
  checkForChanges(history)
  localStorage.setItem(recordsKey, JSON.stringify(records))
  localStorage.setItem(observationsKey, JSON.stringify(notes))
}

export function saveObservations(history, nextObservations) {
  const now = today()
  const notes = validateObservations(nextObservations, now, history.days)
  if (notes.length !== nextObservations.length)
    throw Error('Older observations would expire. Change auto-delete first.')
  checkForChanges(history)
  localStorage.setItem(observationsKey, JSON.stringify(notes))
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
  return true
}

export function localJournalFile() {
  const periods = JSON.parse(localStorage.getItem(recordsKey) ?? '[]')
  const observations = JSON.parse(localStorage.getItem(observationsKey) ?? '[]')
  if (observations.length > 0) return { version: 1, periods, observations }
  return periods
}

export function download(data, filename = 'eile.json') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
