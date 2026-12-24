import { apiUrl } from './apiBase'
import { DEFAULT_CATALOG, defaultKindLabels } from './catalog'
import { daysBetween, offsetDay, periodOn } from './dates'
import { computeCycleEstimates } from './dayIndex'
import { decryptJson, encryptJson, generateShareKey } from './crypto'
import type {
  HistoryState,
  PartnerPayload,
  PartnerShareOptions,
  PartnerShareRecord,
} from './types'

export const PARTNER_SHARE_STORAGE_KEY = 'eile.partnerShare.v1'
const BLOBS_BASE = apiUrl('/api/v1/blobs')

const MOOD_KINDS = new Set(
  (DEFAULT_CATALOG.find(c => c.id === 'mood')?.items ?? []).map(item => item.kind),
)

const SYMPTOM_ENERGY_KINDS = new Set(
  DEFAULT_CATALOG
    .filter(c => c.id === 'symptoms' || c.id === 'energy')
    .flatMap(c => c.items.map(item => item.kind)),
)

export const DEFAULT_SHARE_OPTIONS: PartnerShareOptions = {
  includeEstimates: true,
  includeMood: false,
  includeSymptoms: false,
}

type ShareHistoryInput = Pick<HistoryState, 'periods' | 'observations' | 'date'> | null | undefined

export interface PartnerHashParts {
  id: string
  key: string
}

export interface PartnerUnchangedResponse {
  unchanged: true
  _meta: {
    revision: number | null
  }
}

export type FetchPartnerShareResult = PartnerPayload | PartnerUnchangedResponse

function normalizeOptions(options?: Partial<PartnerShareOptions> | null): PartnerShareOptions {
  return {
    includeEstimates: Boolean(options?.includeEstimates),
    includeMood: Boolean(options?.includeMood),
    includeSymptoms: Boolean(options?.includeSymptoms),
  }
}

export function readPartnerShare(): PartnerShareRecord | null {
  try {
    const raw = localStorage.getItem(PARTNER_SHARE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.key !== 'string') return null
    return {
      ...parsed,
      options: normalizeOptions(parsed.options),
    } as PartnerShareRecord
  } catch {
    return null
  }
}

export const PARTNER_SHARE_EVENT = 'eile:partner-share-change'

export function savePartnerShare(record: PartnerShareRecord, notify = true): void {
  localStorage.setItem(PARTNER_SHARE_STORAGE_KEY, JSON.stringify(record))
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PARTNER_SHARE_EVENT))
  }
}

export function clearPartnerShare(notify = true): void {
  try {
    localStorage.removeItem(PARTNER_SHARE_STORAGE_KEY)
  } catch {
    // Ignore storage removal errors.
  }
  if (notify && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PARTNER_SHARE_EVENT))
  }
}

export function buildShareUrl(id: string, key: string): string {
  return `${window.location.origin}${window.location.pathname}#partner=${id}.${key}`
}

/**
 * Build a strictly minimal partner summary payload.
 * Never includes private notes, sex, contraceptives, BBT, or unopted categories.
 */
export function buildPartnerPayload(
  history: ShareHistoryInput,
  options: Partial<PartnerShareOptions> | null | undefined,
  showEstimates: boolean,
): PartnerPayload {
  const opts = normalizeOptions(options)
  const periods = Array.isArray(history?.periods) ? history.periods : []
  const observations = Array.isArray(history?.observations) ? history.observations : []
  const today = history?.date ?? ''

  const activePeriod = periods.find(p => p.start <= today) ?? null
  const cycleDay = activePeriod && today ? daysBetween(activePeriod.start, today) + 1 : null
  const inPeriod = Boolean(today && periodOn(periods, today))

  const recentPeriods = periods.slice(0, 6).map(p => (
    p.end ? { start: p.start, end: p.end } : { start: p.start }
  ))

  const payload: PartnerPayload = {
    version: 1,
    updatedDay: today,
    inPeriod,
    recentPeriods,
  }

  if (cycleDay != null) {
    payload.cycleDay = cycleDay
  }

  if (opts.includeEstimates && showEstimates && periods.length > 0 && today) {
    const est = computeCycleEstimates(periods, today)
    if (est?.nextPeriodStart) {
      payload.nextPeriodStart = est.nextPeriodStart
      const pmsStart = offsetDay(est.nextPeriodStart, -5)
      const pmsEnd = offsetDay(est.nextPeriodStart, -1)
      payload.pmsWindow = { start: pmsStart, end: pmsEnd }
      payload.inPmsWindow = today >= pmsStart && today <= pmsEnd
    }
    if (est?.fertileStart && est?.fertileEnd) {
      payload.fertileWindow = { start: est.fertileStart, end: est.fertileEnd }
    }
    if (est?.ovulationDay) {
      payload.ovulationDay = est.ovulationDay
    }
    if (activePeriod) {
      let phaseLabel = 'Follicular'
      if (inPeriod) {
        phaseLabel = 'Menstrual'
      } else if (est?.inFertileWindow) {
        phaseLabel = 'Est. fertile window'
      } else if (payload.inPmsWindow) {
        phaseLabel = 'Est. PMS days'
      } else {
        const pastOvulation = est?.ovulationDay
          ? today > est.ovulationDay
          : (cycleDay ?? 0) > Math.round((est?.typicalLength ?? 28) / 2)
        if (pastOvulation) phaseLabel = 'Luteal'
      }
      payload.phaseLabel = phaseLabel
    }
  }

  if (opts.includeMood && today) {
    payload.todayMoods = observations
      .filter(o => o.day === today && MOOD_KINDS.has(o.kind))
      .map(o => ({ kind: o.kind, label: defaultKindLabels[o.kind] ?? o.kind }))
  }

  if (opts.includeSymptoms && today) {
    payload.todaySymptoms = observations
      .filter(o => o.day === today && SYMPTOM_ENERGY_KINDS.has(o.kind))
      .map(o => ({ kind: o.kind, label: defaultKindLabels[o.kind] ?? o.kind }))
  }

  return payload
}

async function requestJson(url: string, init: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch {
    throw new Error('Could not reach the encrypted share server. Your local journal is unaffected.')
  }
  return response
}

/**
 * Create a new zero-knowledge encrypted partner share.
 */
export async function createPartnerShare(
  history: ShareHistoryInput,
  options: Partial<PartnerShareOptions>,
  ttlDays: number,
  showEstimates: boolean,
): Promise<{ record: PartnerShareRecord; shareUrl: string }> {
  const normalizedOptions = normalizeOptions(options)
  const key = await generateShareKey()
  const payload = buildPartnerPayload(history, normalizedOptions, showEstimates)
  const { ciphertext, iv } = await encryptJson(payload, key)

  const response = await requestJson(BLOBS_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ciphertext, iv, ttl_days: ttlDays }),
  })

  if (!response.ok) {
    throw new Error('The encrypted share server could not create a share link right now. Please try again.')
  }

  let data: {
    id: string
    write_token: string
    revision: number
    expires_at?: number | string | null
    updated_at?: number | string | null
  }
  try {
    data = await response.json()
  } catch {
    throw new Error('Unexpected response from the encrypted share server.')
  }

  const record: PartnerShareRecord = {
    id: data.id,
    writeToken: data.write_token,
    key,
    revision: data.revision,
    expiresAt: data.expires_at ?? null,
    ttlDays,
    options: normalizedOptions,
    updatedAt: data.updated_at ?? new Date().toISOString(),
  }

  savePartnerShare(record)
  return { record, shareUrl: buildShareUrl(record.id, record.key) }
}

/**
 * Re-encrypt and upload an updated snapshot for an active partner share.
 */
export async function syncPartnerShare(
  history: ShareHistoryInput,
  showEstimates: boolean,
  overrideOptions?: Partial<PartnerShareOptions>,
  overrideTtlDays?: number,
): Promise<PartnerShareRecord | null> {
  const existing = readPartnerShare()
  if (!existing) return null

  const nextOptions = overrideOptions ? normalizeOptions(overrideOptions) : existing.options
  const nextTtlDays = overrideTtlDays !== undefined ? overrideTtlDays : existing.ttlDays
  const payload = buildPartnerPayload(history, nextOptions, showEstimates)
  const { ciphertext, iv } = await encryptJson(payload, existing.key)

  const response = await requestJson(`${BLOBS_BASE}/${encodeURIComponent(existing.id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${existing.writeToken}`,
      'If-Match': `"${existing.revision}"`,
    },
    body: JSON.stringify({ ciphertext, iv, ttl_days: nextTtlDays }),
  })

  if (response.status === 404) {
    clearPartnerShare()
    throw new Error('This share link has expired or been revoked. Create a new link to share again.')
  }
  if (response.status === 412) {
    throw new Error('This share was updated from another session. Revoke and create a fresh link if needed.')
  }
  if (!response.ok) {
    throw new Error('Could not sync your encrypted snapshot right now. Please try again.')
  }

  let data: {
    revision: number
    updated_at?: number | string | null
    expires_at?: number | string | null
  }
  try {
    data = await response.json()
  } catch {
    throw new Error('Unexpected response from the encrypted share server.')
  }

  const updated: PartnerShareRecord = {
    ...existing,
    revision: data.revision,
    updatedAt: data.updated_at ?? new Date().toISOString(),
    expiresAt: data.expires_at ?? existing.expiresAt,
    ttlDays: nextTtlDays,
    options: nextOptions,
  }
  savePartnerShare(updated)
  return updated
}

/**
 * Delete the remote encrypted blob (ignoring 404) and clear local share state.
 */
export async function revokePartnerShare(): Promise<void> {
  const existing = readPartnerShare()
  if (!existing) {
    clearPartnerShare()
    return
  }

  const response = await requestJson(`${BLOBS_BASE}/${encodeURIComponent(existing.id)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${existing.writeToken}`,
    },
  })

  if (response.ok || response.status === 404) {
    clearPartnerShare()
    return
  }

  throw new Error('Could not revoke the share on the server. Please try again.')
}

/**
 * Parse `#partner=<id>.<key>` from a URL hash safely.
 */
export function parsePartnerHash(hash: string): PartnerHashParts | null {
  if (typeof hash !== 'string') return null
  const match = /^#?partner=([A-Za-z0-9_-]{4,128})\.([A-Za-z0-9_-]{20,128})$/.exec(hash.trim())
  if (!match) return null
  return { id: match[1], key: match[2] }
}

let pendingSyncTimer: ReturnType<typeof setTimeout> | null = null
let syncInFlight = false
let queuedSyncArgs: { history: ShareHistoryInput; showEstimates: boolean } | null = null

/**
 * Seamlessly sync an active encrypted partner share in the background
 * (debounced & coalesced so rapid taps issue a single encrypted PUT).
 */
export function schedulePartnerSync(
  history: ShareHistoryInput,
  showEstimates: boolean,
  delayMs = 350,
): void {
  if (!readPartnerShare()) return
  queuedSyncArgs = { history, showEstimates }
  if (pendingSyncTimer) clearTimeout(pendingSyncTimer)
  pendingSyncTimer = setTimeout(async () => {
    pendingSyncTimer = null
    if (syncInFlight || !queuedSyncArgs) return
    syncInFlight = true
    try {
      while (queuedSyncArgs) {
        const { history: h, showEstimates: est } = queuedSyncArgs
        queuedSyncArgs = null
        if (!readPartnerShare()) break
        try {
          await syncPartnerShare(h, est)
        } catch {
          // Stay silent in background; user can also inspect status in Settings.
        }
      }
    } finally {
      syncInFlight = false
    }
  }, delayMs)
}

/**
 * Fetch an encrypted blob by id and decrypt it locally using key.
 * Pass `lastRevision` to send If-None-Match and get `{ unchanged: true }` on 304.
 */
export async function fetchPartnerShare(
  id: string,
  key: string,
  lastRevision: number | null = null,
): Promise<FetchPartnerShareResult> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (lastRevision != null) headers['If-None-Match'] = `"${lastRevision}"`
  const response = await requestJson(`${BLOBS_BASE}/${encodeURIComponent(id)}`, {
    method: 'GET',
    headers,
  })

  if (response.status === 304) {
    return { unchanged: true, _meta: { revision: lastRevision } }
  }
  if (response.status === 404 || response.status === 410) {
    const err = new Error('This share has ended or expired.') as Error & { code?: string }
    err.code = 'NOT_FOUND'
    throw err
  }
  if (!response.ok) {
    throw new Error('Could not load this shared snapshot right now. Please try again.')
  }

  let data: {
    ciphertext: string
    iv: string
    revision: number
    updated_at?: number | string | null
    expires_at?: number | string | null
  }
  try {
    data = await response.json()
  } catch {
    throw new Error('Received an invalid response from the share server.')
  }

  const payload = await decryptJson<PartnerPayload>({ ciphertext: data.ciphertext, iv: data.iv }, key)
  return {
    ...payload,
    _meta: {
      revision: data.revision,
      updatedAt: data.updated_at ?? null,
      expiresAt: data.expires_at ?? null,
    },
  }
}
