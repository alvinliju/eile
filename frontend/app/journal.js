import { DEFAULT_CATALOG, DEFAULT_ENABLED_CATEGORIES, defaultKindLabels } from './catalog.js'

export async function api(path, options = {}) {
  const response = await fetch('/api/v1' + path, options)
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}))
    const error = new Error(typeof problem.detail === 'string' ? problem.detail : 'Check the dates and try again.')
    error.status = response.status
    throw error
  }
  if (response.status !== 204) return response.json()
}

export async function loadJournal() {
  const profile = await api('/me')
  const [periods, observations, summary, catalogData] = await Promise.all([
    api('/periods'),
    api('/observations'),
    api('/insights/cycle'),
    api('/catalog').catch(() => ({
      categories: DEFAULT_CATALOG,
      default_categories: DEFAULT_ENABLED_CATEGORIES,
    })),
  ])
  return {
    date: profile.today,
    days: profile.retention_days ?? 0,
    periods,
    observations,
    summary,
    catalog: catalogData.categories ?? DEFAULT_CATALOG,
    enabledCategories: profile.enabled_categories ?? catalogData.default_categories ?? DEFAULT_ENABLED_CATEGORIES,
  }
}

export function saveCategories(categories) {
  return api('/me/categories', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ categories }),
  })
}

export function writePeriod(period, existing) {
  const headers = { 'Content-Type': 'application/json' }
  if (existing) headers['If-Match'] = '"' + existing.revision + '"'
  return api(existing ? '/periods/' + existing.id : '/periods', {
    method: existing ? 'PATCH' : 'POST',
    headers,
    body: JSON.stringify(period),
  })
}

export function deletePeriod(period) {
  return api('/periods/' + period.id, {
    method: 'DELETE',
    headers: { 'If-Match': '"' + period.revision + '"' },
  })
}

export function previewImport(payload) {
  return api('/journal/import-preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function importJournal(payload, revision) {
  return api('/journal/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'If-Match': '"' + revision + '"' },
    body: JSON.stringify(payload),
  })
}

export const observationLabels = defaultKindLabels

export function writeObservation(observation, existing) {
  const headers = { 'Content-Type': 'application/json' }
  if (existing) headers['If-Match'] = '"' + existing.revision + '"'
  return api(existing ? '/observations/' + existing.id : '/observations', {
    method: existing ? 'PATCH' : 'POST',
    headers,
    body: JSON.stringify(observation),
  })
}

export function deleteObservation(observation) {
  return api('/observations/' + observation.id, {
    method: 'DELETE',
    headers: { 'If-Match': '"' + observation.revision + '"' },
  })
}

export function listPartnerShares() {
  return api('/partner/shares')
}

export function createPartnerShare(periodIds) {
  return api('/partner/shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ period_ids: periodIds }),
  })
}

export function updatePartnerSharePeriods(shareId, periodIds, revision) {
  return api('/partner/shares/' + shareId + '/periods', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': '"' + revision + '"' },
    body: JSON.stringify({ period_ids: periodIds }),
  })
}

export function acceptPartnerInvite(token) {
  return api('/partner/invites/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
}

export function revokePartnerShare(shareId) {
  return api('/partner/shares/' + shareId, { method: 'DELETE' })
}
