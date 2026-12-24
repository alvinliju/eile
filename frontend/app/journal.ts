import { DEFAULT_CATALOG, DEFAULT_ENABLED_CATEGORIES, defaultKindLabels } from './catalog'
import type { CatalogCategory, CycleSummary, Observation, Period } from './types'

export type ApiError = Error & { status?: number }

export interface LoadedJournal {
  date: string
  days: number
  periods: Period[]
  observations: Observation[]
  summary: CycleSummary
  catalog: CatalogCategory[]
  enabledCategories: string[]
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch('/api/v1' + path, options)
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}))
    const error: ApiError = new Error(
      typeof problem.detail === 'string' ? problem.detail : 'Check the dates and try again.',
    )
    error.status = response.status
    throw error
  }
  if (response.status !== 204) return response.json()
  return undefined as T
}

export async function loadJournal(): Promise<LoadedJournal> {
  const profile = await api<{
    today: string
    retention_days?: number | null
    enabled_categories?: string[] | null
  }>('/me')
  const [periods, observations, summary, catalogData] = await Promise.all([
    api<Period[]>('/periods'),
    api<Observation[]>('/observations'),
    api<CycleSummary>('/insights/cycle'),
    api<{ categories?: CatalogCategory[]; default_categories?: string[] }>('/catalog').catch(() => ({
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

export function saveCategories(categories: string[]) {
  return api('/me/categories', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ categories }),
  })
}

export function writePeriod(period: Partial<Period>, existing?: Period | null) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (existing) headers['If-Match'] = '"' + existing.revision + '"'
  return api<Period>(existing ? '/periods/' + existing.id : '/periods', {
    method: existing ? 'PATCH' : 'POST',
    headers,
    body: JSON.stringify(period),
  })
}

export function deletePeriod(period: Period) {
  return api('/periods/' + period.id, {
    method: 'DELETE',
    headers: { 'If-Match': '"' + period.revision + '"' },
  })
}

export function previewImport(payload: unknown) {
  return api('/journal/import-preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function importJournal(payload: unknown, revision: string | number) {
  return api('/journal/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'If-Match': '"' + revision + '"' },
    body: JSON.stringify(payload),
  })
}

export const observationLabels: Record<string, string> = defaultKindLabels

export function writeObservation(observation: Partial<Observation>, existing?: Observation | null) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (existing) headers['If-Match'] = '"' + existing.revision + '"'
  return api<Observation>(existing ? '/observations/' + existing.id : '/observations', {
    method: existing ? 'PATCH' : 'POST',
    headers,
    body: JSON.stringify(observation),
  })
}

export function deleteObservation(observation: Observation) {
  return api('/observations/' + observation.id, {
    method: 'DELETE',
    headers: { 'If-Match': '"' + observation.revision + '"' },
  })
}

export function listPartnerShares() {
  return api('/partner/shares')
}

export function createPartnerShare(periodIds: string[]) {
  return api('/partner/shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ period_ids: periodIds }),
  })
}

export function updatePartnerSharePeriods(
  shareId: string,
  periodIds: string[],
  revision: string | number,
) {
  return api('/partner/shares/' + shareId + '/periods', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': '"' + revision + '"' },
    body: JSON.stringify({ period_ids: periodIds }),
  })
}

export function acceptPartnerInvite(token: string) {
  return api('/partner/invites/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
}

export function revokePartnerShare(shareId: string) {
  return api('/partner/shares/' + shareId, { method: 'DELETE' })
}
