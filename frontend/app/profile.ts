import { VALID_OBSERVATION_KINDS } from './catalog'
import { categoriesKey, estimatesKey, checkForChanges, saveInitialStart, saveLocalCategories, saveShowEstimates } from './storage'
import type { HistoryState } from './types'

export interface Profile {
  nickname: string
  age: string
  goals: string[]
  regularity: string
  duration: number | null
  symptoms: string[]
}

const key = 'eile.profile.v1'
const goals = new Set(['period', 'patterns', 'mood', 'contraception', 'sex', 'simple'])


function choices(value: unknown, allowed: Set<string>): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(id => allowed.has(id)))] : []
}

export function loadProfile(): Profile {
  let p: Partial<Profile> = {}
  try {
    p = JSON.parse(localStorage.getItem(key) || '{}') ?? {}
  } catch {
    // Invalid or unavailable preferences should never block access to the journal.
  }
  return {
    nickname: typeof p.nickname === 'string' ? p.nickname.trim() : '',
    age: typeof p.age === 'string' ? p.age : '',
    regularity: typeof p.regularity === 'string' ? p.regularity : '',
    duration: Number.isInteger(p.duration) && p.duration > 0 ? p.duration : null,
    goals: choices(p.goals, goals),
    symptoms: choices(p.symptoms, VALID_OBSERVATION_KINDS),
  }
}

export function clearProfile(history: HistoryState) {
  checkForChanges(history)
  localStorage.removeItem(key)
}

export function applyProfile(history: HistoryState, profile: Profile, editing: boolean, start?: string) {
  checkForChanges(history)
  const before = [key, categoriesKey, estimatesKey].map(k => [k, localStorage.getItem(k)] as const)
  try {
    savePreferences(history, profile, editing)
    if (start && !editing) saveInitialStart(history, start)
  } catch (error) {
    // Restore in reverse write order on quota or validation failures.
    for (const [k, value] of before) {
      if (value === null) localStorage.removeItem(k)
      else if (localStorage.getItem(k) !== value) localStorage.setItem(k, value)
    }
    throw error
  }
}

function savePreferences(history: HistoryState, profile: Profile, editing: boolean) {
  const previous = loadProfile()
  const selected = new Set(profile.goals)
  const changed = (a: string[], b: string[]) =>
    a.length !== b.length || a.some(id => !b.includes(id))
  const goalsChanged = changed(previous.goals, profile.goals)
  const trackingChanged = goalsChanged || changed(previous.symptoms, profile.symptoms)
  if (trackingChanged && selected.size) {
    // Keep independently configured shortcuts when revisiting setup.
    const categories = new Set(editing ? history.enabledCategories : ['flow'])
    if (selected.has('period')) categories.add('flow')
    if (selected.has('patterns')) categories.add('symptoms')
    if (selected.has('mood')) categories.add('mood').add('energy')
    if (selected.has('sex')) categories.add('sex')
    if (selected.has('contraception')) categories.add('contraceptives')
    for (const c of history.catalog) {
      if (c.items.some(item => profile.symptoms.includes(item.kind))) categories.add(c.id)
    }
    saveLocalCategories([...categories])
  }
  if (goalsChanged || profile.regularity !== previous.regularity) {
    if (profile.regularity === 'No current periods' || selected.has('simple')) {
      saveShowEstimates(false)
    } else if (selected.has('period') && !previous.goals.includes('period')) {
      saveShowEstimates(true)
    }
  }
  localStorage.setItem(key, JSON.stringify(profile))
}
