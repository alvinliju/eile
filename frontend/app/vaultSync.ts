import { apiUrl } from './apiBase'
import { decryptJson, deriveAuthHash, deriveVaultKey, encryptJson, generateSalt } from './crypto'
import { today, validDate } from './dates'
import { clearPartnerShare, readPartnerShare, savePartnerShare } from './partnerShare'
import { readHistory, readShowEstimates, writeLocalVaultData } from './storage'
import type { Observation, PartnerShareRecord, Period } from './types'
import { isClotKind, mergeClotEntries } from './clotLog'

export const VAULT_SYNC_STORAGE_KEY = 'eile.vaultSync.v1'
export const VAULT_SYNC_EVENT = 'eile:vault-sync-change'

export interface VaultSyncState {
  email: string
  plan: string
  sessionToken: string
  kdfSalt: string
  vaultKey: string
  revision: number
  lastSyncedAt: number | string | null
  syncedClotEntries?: Observation[]
}

export interface VaultSnapshot {
  version: 1
  updatedAt: number
  periods: Period[]
  observations: Observation[]
  notes: Record<string, string>
  settings: {
    enabledCategories?: string[]
    showEstimates?: boolean
    retentionDays?: number
  }
  partnerShare?: PartnerShareRecord | null
}

export interface RequestCodeResponse {
  ok: boolean
  expires_in: number
  dev_code?: string
}

export interface AuthUser {
  id: string
  email: string
  plan: string
}

export interface VerifyCodeResponse {
  session_token: string
  user: AuthUser
  has_vault: boolean
  vault_revision: number
}

export type AuthResponse = VerifyCodeResponse

export interface SyncDevice {
  id: string
  device_label: string | null
  created_at: number | string
}

export interface MeResponse {
  user: AuthUser
  has_vault: boolean
  vault_revision: number
  devices: SyncDevice[]
}

export type PushVaultResult =
  | { synced: false }
  | { synced: true; revision: number; mergedRemote?: boolean }

export type PullVaultResult =
  | { unchanged: true }
  | { updated: true; revision: number }

interface RemoteVaultResponse {
  ciphertext: string
  iv: string
  kdf_salt: string
  revision: number
  updated_at?: number | string | null
}

interface PutVaultResponse {
  revision: number
  updated_at?: number | string | null
}

function emitVaultSyncChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(VAULT_SYNC_EVENT))
  }
}

export function readVaultSyncState(): VaultSyncState | null {
  try {
    const raw = localStorage.getItem(VAULT_SYNC_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (
      !parsed ||
      typeof parsed.email !== 'string' ||
      typeof parsed.sessionToken !== 'string' ||
      typeof parsed.kdfSalt !== 'string' ||
      typeof parsed.vaultKey !== 'string' ||
      typeof parsed.revision !== 'number'
    ) {
      return null
    }
    return {
      email: parsed.email,
      plan: typeof parsed.plan === 'string' ? parsed.plan : 'beta',
      sessionToken: parsed.sessionToken,
      kdfSalt: parsed.kdfSalt,
      vaultKey: parsed.vaultKey,
      revision: parsed.revision,
      lastSyncedAt: parsed.lastSyncedAt ?? null,
      ...(Array.isArray(parsed.syncedClotEntries) ? {
        syncedClotEntries: parsed.syncedClotEntries
          .map(cleanObservation)
          .filter((entry): entry is Observation => entry !== null && isClotKind(entry.kind)),
      } : {}),
    }
  } catch {
    return null
  }
}

export function saveVaultSyncState(state: VaultSyncState): void {
  localStorage.setItem(VAULT_SYNC_STORAGE_KEY, JSON.stringify(state))
  emitVaultSyncChange()
}

export function clearVaultSyncState(): void {
  try {
    localStorage.removeItem(VAULT_SYNC_STORAGE_KEY)
  } catch {
    // Ignore storage removal errors.
  }
  emitVaultSyncChange()
}

function cleanPeriod(p: Period): Period | null {
  if (!p || !validDate(p.start)) return null
  if (p.end != null && p.end !== '') {
    if (!validDate(p.end) || p.end < p.start) return { start: p.start }
    return { start: p.start, end: p.end }
  }
  return { start: p.start }
}

function cleanObservation(o: Observation): Observation | null {
  if (!o || !validDate(o.day) || typeof o.kind !== 'string' || !o.kind) return null
  if (typeof o.value === 'number' && Number.isFinite(o.value)) {
    return { day: o.day, kind: o.kind, value: Math.round(o.value * 100) / 100 }
  }
  return { day: o.day, kind: o.kind }
}

function cleanNotes(notes: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!notes || typeof notes !== 'object') return out
  for (const [day, text] of Object.entries(notes)) {
    if (!validDate(day) || typeof text !== 'string') continue
    const trimmed = text.trim()
    if (trimmed) out[day] = trimmed
  }
  return out
}

function parseTimestamp(ts: number | string | null | undefined): number {
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return ts < 1e12 ? ts * 1000 : ts
  }
  if (typeof ts === 'string' && ts) {
    const parsed = Date.parse(ts)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

function normalizeSnapshot(raw: unknown): VaultSnapshot {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<VaultSnapshot>
  const periods = Array.isArray(obj.periods)
    ? obj.periods.map(cleanPeriod).filter((p): p is Period => p !== null)
    : []
  const observations = Array.isArray(obj.observations)
    ? obj.observations.map(cleanObservation).filter((o): o is Observation => o !== null)
    : []
  const notes = cleanNotes(obj.notes)
  const settings = obj.settings && typeof obj.settings === 'object' ? obj.settings : {}
  const partnerShare =
    obj.partnerShare &&
    typeof obj.partnerShare === 'object' &&
    typeof obj.partnerShare.id === 'string' &&
    typeof obj.partnerShare.key === 'string'
      ? obj.partnerShare
      : null

  return {
    version: 1,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0,
    periods,
    observations,
    notes,
    settings: {
      ...(Array.isArray(settings.enabledCategories) ? { enabledCategories: settings.enabledCategories } : {}),
      ...(typeof settings.showEstimates === 'boolean' ? { showEstimates: settings.showEstimates } : {}),
      ...(typeof settings.retentionDays === 'number' ? { retentionDays: settings.retentionDays } : {}),
    },
    partnerShare,
  }
}

export function buildLocalVaultSnapshot(): VaultSnapshot {
  const history = readHistory()
  const showEstimates = readShowEstimates()
  const partnerShare = readPartnerShare()

  if (!('periods' in history)) {
    return {
      version: 1,
      updatedAt: Date.now(),
      periods: [],
      observations: [],
      notes: {},
      settings: { showEstimates },
      partnerShare,
    }
  }

  return {
    version: 1,
    updatedAt: Date.now(),
    periods: history.periods.map(p => (p.end ? { start: p.start, end: p.end } : { start: p.start })),
    observations: history.observations.map(o =>
      typeof o.value === 'number' ? { day: o.day, kind: o.kind, value: o.value } : { day: o.day, kind: o.kind },
    ),
    notes: cleanNotes(history.notes),
    settings: {
      enabledCategories: history.enabledCategories,
      showEstimates,
      retentionDays: history.days,
    },
    partnerShare,
  }
}

function resolveNonOverlappingPeriods(
  entries: Array<{ period: Period; source: 'local' | 'remote' | 'both' }>,
  localIsNewer: boolean,
): Period[] {
  const sorted = [...entries].sort((a, b) => b.period.start.localeCompare(a.period.start))
  const kept: Array<{ period: Period; source: 'local' | 'remote' | 'both' }> = []

  for (const item of sorted) {
    if (kept.length === 0) {
      kept.push(item)
      continue
    }
    const prev = kept[kept.length - 1]
    const itemEnd = item.period.end ?? item.period.start
    if (itemEnd < prev.period.start) {
      kept.push(item)
      continue
    }
    // Overlap between different start dates: prefer the newer snapshot's entry deterministically.
    const itemPreferred =
      item.source !== prev.source &&
      ((localIsNewer && item.source === 'local') || (!localIsNewer && item.source === 'remote'))
    if (itemPreferred) {
      kept[kept.length - 1] = item
    }
  }

  return kept.map(k => k.period)
}

export function mergeVaultSnapshots(
  localRaw: VaultSnapshot, remoteRaw: VaultSnapshot, syncedClotEntries?: Observation[],
): VaultSnapshot {
  const local = normalizeSnapshot(localRaw)
  const remote = normalizeSnapshot(remoteRaw)
  const localIsNewer = local.updatedAt >= remote.updatedAt

  // 1. Union periods by start, preferring non-null end / newer snapshot on tie.
  const periodMap = new Map<string, { period: Period; source: 'local' | 'remote' | 'both' }>()
  for (const p of remote.periods) {
    periodMap.set(p.start, { period: p, source: 'remote' })
  }
  for (const p of local.periods) {
    const existing = periodMap.get(p.start)
    if (!existing) {
      periodMap.set(p.start, { period: p, source: 'local' })
      continue
    }
    const remoteP = existing.period
    const localHasEnd = Boolean(p.end)
    const remoteHasEnd = Boolean(remoteP.end)
    let chosen: Period
    if (localHasEnd && !remoteHasEnd) {
      chosen = p
    } else if (!localHasEnd && remoteHasEnd) {
      chosen = remoteP
    } else {
      chosen = localIsNewer ? p : remoteP
    }
    periodMap.set(p.start, { period: chosen, source: 'both' })
  }
  const periods = resolveNonOverlappingPeriods(Array.from(periodMap.values()), localIsNewer)

  // 2. Union observations by day|kind, preferring newer snapshot on conflict.
  const obsMap = new Map<string, Observation>()
  const firstObs = localIsNewer ? remote.observations : local.observations
  const secondObs = localIsNewer ? local.observations : remote.observations
  for (const o of firstObs) if (!isClotKind(o.kind)) obsMap.set(`${o.day}|${o.kind}`, o)
  for (const o of secondObs) if (!isClotKind(o.kind)) obsMap.set(`${o.day}|${o.kind}`, o)
  const clots = mergeClotEntries(local.observations, remote.observations, localIsNewer, syncedClotEntries)
  const observations = [...obsMap.values(), ...clots].sort(
    (a, b) => b.day.localeCompare(a.day) || a.kind.localeCompare(b.kind),
  )

  // 3. Merge notes per day, preferring newer snapshot on conflict.
  const notes: Record<string, string> = {}
  const firstNotes = localIsNewer ? remote.notes : local.notes
  const secondNotes = localIsNewer ? local.notes : remote.notes
  for (const [day, text] of Object.entries(firstNotes)) notes[day] = text
  for (const [day, text] of Object.entries(secondNotes)) notes[day] = text

  // 4. Merge settings (if local device is completely empty, prefer remote settings).
  const localEmpty =
    local.periods.length === 0 &&
    local.observations.length === 0 &&
    Object.keys(local.notes).length === 0
  const remoteHasData =
    remote.periods.length > 0 ||
    remote.observations.length > 0 ||
    Object.keys(remote.notes).length > 0
  const preferLocalSettings = !(localEmpty && remoteHasData) && localIsNewer
  const primarySettings = preferLocalSettings ? local.settings : remote.settings
  const fallbackSettings = preferLocalSettings ? remote.settings : local.settings
  const settings: VaultSnapshot['settings'] = {
    ...(primarySettings.enabledCategories !== undefined
      ? { enabledCategories: primarySettings.enabledCategories }
      : fallbackSettings.enabledCategories !== undefined
        ? { enabledCategories: fallbackSettings.enabledCategories }
        : {}),
    ...(primarySettings.showEstimates !== undefined
      ? { showEstimates: primarySettings.showEstimates }
      : fallbackSettings.showEstimates !== undefined
        ? { showEstimates: fallbackSettings.showEstimates }
        : {}),
    ...(primarySettings.retentionDays !== undefined
      ? { retentionDays: primarySettings.retentionDays }
      : fallbackSettings.retentionDays !== undefined
        ? { retentionDays: fallbackSettings.retentionDays }
        : {}),
  }

  // 5. Pick partnerShare with higher revision or newer updatedAt.
  let partnerShare: PartnerShareRecord | null = null
  if (local.partnerShare && remote.partnerShare) {
    if (local.partnerShare.revision !== remote.partnerShare.revision) {
      partnerShare =
        local.partnerShare.revision > remote.partnerShare.revision
          ? local.partnerShare
          : remote.partnerShare
    } else {
      const localTs = parseTimestamp(local.partnerShare.updatedAt)
      const remoteTs = parseTimestamp(remote.partnerShare.updatedAt)
      partnerShare = localTs > remoteTs ? local.partnerShare : remote.partnerShare
    }
  } else {
    partnerShare = local.partnerShare ?? remote.partnerShare ?? null
  }

  return {
    version: 1,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    periods,
    observations,
    notes,
    settings,
    partnerShare,
  }
}

export function applyVaultSnapshotToLocal(snapshotRaw: VaultSnapshot): void {
  const snapshot = normalizeSnapshot(snapshotRaw)
  const now = today()

  const safePeriods = resolveNonOverlappingPeriods(
    snapshot.periods
      .filter(p => (p.end ?? p.start) <= now)
      .map(period => ({ period, source: 'remote' as const })),
    false,
  )
  const safeObservations = snapshot.observations.filter(o => o.day <= now)
  const safeNotes: Record<string, string> = {}
  for (const [day, text] of Object.entries(snapshot.notes)) {
    if (day <= now) safeNotes[day] = text
  }

  writeLocalVaultData({
    periods: safePeriods,
    observations: safeObservations,
    notes: safeNotes,
    enabledCategories: snapshot.settings.enabledCategories,
    showEstimates: snapshot.settings.showEstimates,
    retentionDays: snapshot.settings.retentionDays,
  })

  if (snapshot.partnerShare) {
    savePartnerShare(snapshot.partnerShare, false)
  } else if (snapshotRaw.partnerShare === null) {
    clearPartnerShare(false)
  }
}

function snapshotsHaveSameContent(a: VaultSnapshot, b: VaultSnapshot): boolean {
  const strip = (s: VaultSnapshot) =>
    JSON.stringify({
      periods: s.periods,
      observations: s.observations,
      notes: Object.keys(s.notes)
        .sort()
        .reduce<Record<string, string>>((acc, key) => {
          acc[key] = s.notes[key]
          return acc
        }, {}),
      settings: s.settings,
      partnerShare: s.partnerShare ?? null,
    })
  return strip(normalizeSnapshot(a)) === strip(normalizeSnapshot(b))
}

async function apiRequest(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(apiUrl(url), init)
  } catch {
    throw new Error('Could not reach the sync server. Your local journal is unaffected.')
  }
}

async function extractErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json()
    if (data && typeof data.error === 'string' && data.error.trim()) return data.error
    if (data && typeof data.message === 'string' && data.message.trim()) return data.message
    if (data && typeof data.detail === 'string' && data.detail.trim()) return data.detail
  } catch {
    // Ignore non-JSON error body.
  }
  return fallback
}

async function decryptVaultPayload(
  payload: Pick<RemoteVaultResponse, 'ciphertext' | 'iv'>,
  vaultKey: string,
): Promise<VaultSnapshot> {
  try {
    const decrypted = await decryptJson<VaultSnapshot>(
      { ciphertext: payload.ciphertext, iv: payload.iv },
      vaultKey,
    )
    return normalizeSnapshot(decrypted)
  } catch {
    throw new Error('Incorrect backup password. Please check it and try again.')
  }
}

export function defaultDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser'
  const ua = navigator.userAgent
  if (/iPhone/i.test(ua)) return 'iPhone'
  if (/iPad/i.test(ua)) return 'iPad'
  if (/Android/i.test(ua)) return 'Android'
  if (/Mac/i.test(ua)) return 'Mac browser'
  if (/Windows/i.test(ua)) return 'Windows browser'
  if (/Linux/i.test(ua)) return 'Linux browser'
  return 'Web browser'
}

export async function registerWithPassword(
  email: string,
  password: string,
  deviceLabel = defaultDeviceLabel(),
): Promise<VaultSyncState> {
  const cleanedEmail = email.trim().toLowerCase()
  const auth_hash = await deriveAuthHash(cleanedEmail, password)
  const response = await apiRequest('/api/v1/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: cleanedEmail,
      auth_hash,
      device_label: deviceLabel,
    }),
  })
  if (response.status === 409) {
    throw new Error('An account with this email already exists. Try signing in instead.')
  }
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Could not create your account right now.'))
  }
  const res = (await response.json()) as AuthResponse
  return initializeVault(res.session_token, res.user.email, res.user.plan, password)
}

export async function loginWithPassword(
  email: string,
  password: string,
  deviceLabel = defaultDeviceLabel(),
): Promise<{ state: VaultSyncState; mergedLocal: boolean; initializedNew: boolean }> {
  const cleanedEmail = email.trim().toLowerCase()
  const auth_hash = await deriveAuthHash(cleanedEmail, password)
  const response = await apiRequest('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: cleanedEmail,
      auth_hash,
      device_label: deviceLabel,
    }),
  })
  if (response.status === 401) {
    throw new Error('Incorrect email or password. Please check and try again.')
  }
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Could not sign in right now.'))
  }
  const res = (await response.json()) as AuthResponse
  if (res.has_vault) {
    const { state, mergedLocal } = await unlockAndPullVault(
      res.session_token,
      res.user.email,
      res.user.plan,
      password,
    )
    return { state, mergedLocal, initializedNew: false }
  }
  const state = await initializeVault(res.session_token, res.user.email, res.user.plan, password)
  return { state, mergedLocal: false, initializedNew: true }
}

export async function requestLoginCode(email: string): Promise<RequestCodeResponse> {
  const cleaned = email.trim().toLowerCase()
  const response = await apiRequest('/api/v1/auth/request-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleaned }),
  })
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Could not send a sign-in code right now.'))
  }
  return (await response.json()) as RequestCodeResponse
}

export async function verifyLoginCode(
  email: string,
  code: string,
  deviceLabel = defaultDeviceLabel(),
): Promise<VerifyCodeResponse> {
  const cleanedEmail = email.trim().toLowerCase()
  const cleanedCode = code.trim()
  const response = await apiRequest('/api/v1/auth/verify-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: cleanedEmail,
      code: cleanedCode,
      device_label: deviceLabel,
    }),
  })
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Invalid or expired sign-in code.'))
  }
  return (await response.json()) as VerifyCodeResponse
}

export async function fetchMe(sessionToken: string): Promise<MeResponse> {
  const response = await apiRequest('/api/v1/auth/me', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      Accept: 'application/json',
    },
  })
  if (response.status === 401) {
    throw new Error('Session expired. Sign in again to resume encrypted sync.')
  }
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Could not load sync account details.'))
  }
  return (await response.json()) as MeResponse
}

export async function logoutSync(): Promise<void> {
  const state = readVaultSyncState()
  if (state?.sessionToken) {
    try {
      await apiRequest('/api/v1/auth/logout', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${state.sessionToken}`,
        },
      })
    } catch {
      // Clear local sync state even if offline.
    }
  }
  clearVaultSyncState()
}

export async function deleteSyncAccount(): Promise<void> {
  const state = readVaultSyncState()
  if (!state?.sessionToken) {
    clearVaultSyncState()
    return
  }
  const response = await apiRequest('/api/v1/account', {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${state.sessionToken}`,
    },
  })
  if (response.ok || response.status === 401 || response.status === 404) {
    clearVaultSyncState()
    return
  }
  throw new Error(await extractErrorMessage(response, 'Could not delete your sync account right now.'))
}

export async function initializeVault(
  sessionToken: string,
  email: string,
  plan: string,
  passphrase: string,
): Promise<VaultSyncState> {
  const kdfSalt = generateSalt()
  const vaultKey = await deriveVaultKey(passphrase, kdfSalt)
  const snapshot = buildLocalVaultSnapshot()
  const { ciphertext, iv } = await encryptJson(snapshot, vaultKey)

  const response = await apiRequest('/api/v1/vault', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionToken}`,
      'If-Match': '"0"',
    },
    body: JSON.stringify({ ciphertext, iv, kdf_salt: kdfSalt }),
  })

  if (response.status === 412) {
    throw new Error('A cloud backup already exists for this account. Sign in again to unlock it.')
  }
  if (response.status === 401) {
    throw new Error('Session expired. Sign in again to continue.')
  }
  if (!response.ok) {
    throw new Error(await extractErrorMessage(response, 'Could not set up your cloud backup.'))
  }

  const data = (await response.json()) as PutVaultResponse
  const nextState: VaultSyncState = {
    email,
    plan,
    sessionToken,
    kdfSalt,
    vaultKey,
    revision: data.revision,
    lastSyncedAt: data.updated_at ?? Date.now(),
    syncedClotEntries: snapshot.observations.filter(o => isClotKind(o.kind)),
  }
  saveVaultSyncState(nextState)
  return nextState
}

export async function unlockAndPullVault(
  sessionToken: string,
  email: string,
  plan: string,
  passphrase: string,
): Promise<{ state: VaultSyncState; mergedLocal: boolean }> {
  const getResp = await apiRequest('/api/v1/vault', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      Accept: 'application/json',
    },
  })

  if (getResp.status === 401) {
    throw new Error('Session expired. Sign in again to continue.')
  }
  if (getResp.status === 404) {
    throw new Error('No cloud backup found for this account yet.')
  }
  if (!getResp.ok) {
    throw new Error(await extractErrorMessage(getResp, 'Could not fetch your cloud backup.'))
  }

  const remoteData = (await getResp.json()) as RemoteVaultResponse
  const vaultKey = await deriveVaultKey(passphrase, remoteData.kdf_salt)
  const remoteSnapshot = await decryptVaultPayload(remoteData, vaultKey)
  const localSnapshot = buildLocalVaultSnapshot()
  const merged = mergeVaultSnapshots(localSnapshot, remoteSnapshot)

  applyVaultSnapshotToLocal(merged)

  let revision = remoteData.revision
  let lastSyncedAt: number | string | null = remoteData.updated_at ?? Date.now()
  let mergedLocal = false

  if (!snapshotsHaveSameContent(merged, remoteSnapshot)) {
    const mergedForPush: VaultSnapshot = { ...merged, updatedAt: Date.now() }
    const { ciphertext, iv } = await encryptJson(mergedForPush, vaultKey)
    const putResp = await apiRequest('/api/v1/vault', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionToken}`,
        'If-Match': `"${remoteData.revision}"`,
      },
      body: JSON.stringify({ ciphertext, iv, kdf_salt: remoteData.kdf_salt }),
    })
    if (putResp.ok) {
      const putData = (await putResp.json()) as PutVaultResponse
      revision = putData.revision
      lastSyncedAt = putData.updated_at ?? Date.now()
      mergedLocal = true
    }
  }

  const nextState: VaultSyncState = {
    email,
    plan,
    sessionToken,
    kdfSalt: remoteData.kdf_salt,
    vaultKey,
    revision,
    lastSyncedAt,
    syncedClotEntries: (mergedLocal ? merged : remoteSnapshot).observations.filter(o => isClotKind(o.kind)),
  }
  saveVaultSyncState(nextState)
  return { state: nextState, mergedLocal }
}

export async function pushVaultUpdate(): Promise<PushVaultResult> {
  const state = readVaultSyncState()
  if (!state) return { synced: false }

  const localSnapshot = buildLocalVaultSnapshot()
  const { ciphertext, iv } = await encryptJson(localSnapshot, state.vaultKey)

  const putResp = await apiRequest('/api/v1/vault', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${state.sessionToken}`,
      'If-Match': `"${state.revision}"`,
    },
    body: JSON.stringify({ ciphertext, iv, kdf_salt: state.kdfSalt }),
  })

  if (putResp.status === 401) {
    clearVaultSyncState()
    throw new Error('Session expired. Sign in again to resume encrypted sync.')
  }

  if (putResp.ok) {
    const data = (await putResp.json()) as PutVaultResponse
    saveVaultSyncState({
      ...state,
      revision: data.revision,
      lastSyncedAt: data.updated_at ?? Date.now(),
      syncedClotEntries: localSnapshot.observations.filter(o => isClotKind(o.kind)),
    })
    return { synced: true, revision: data.revision }
  }

  if (putResp.status !== 412) {
    throw new Error(await extractErrorMessage(putResp, 'Could not sync your backup right now.'))
  }

  // Conflict (412): fetch remote, decrypt, merge, apply locally, re-encrypt, retry once.
  const remoteResp = await apiRequest('/api/v1/vault', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${state.sessionToken}`,
      Accept: 'application/json',
    },
  })
  if (remoteResp.status === 401) {
    clearVaultSyncState()
    throw new Error('Session expired. Sign in again to resume encrypted sync.')
  }
  if (!remoteResp.ok) {
    throw new Error(await extractErrorMessage(remoteResp, 'Could not resolve a sync conflict right now.'))
  }

  const remoteData = (await remoteResp.json()) as RemoteVaultResponse
  const remoteSnapshot = await decryptVaultPayload(remoteData, state.vaultKey)
  const merged: VaultSnapshot = {
    ...mergeVaultSnapshots(localSnapshot, remoteSnapshot, state.syncedClotEntries),
    updatedAt: Date.now(),
  }
  applyVaultSnapshotToLocal(merged)

  const reEncrypted = await encryptJson(merged, state.vaultKey)
  const retryResp = await apiRequest('/api/v1/vault', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${state.sessionToken}`,
      'If-Match': `"${remoteData.revision}"`,
    },
    body: JSON.stringify({
      ciphertext: reEncrypted.ciphertext,
      iv: reEncrypted.iv,
      kdf_salt: remoteData.kdf_salt,
    }),
  })

  if (retryResp.status === 401) {
    clearVaultSyncState()
    throw new Error('Session expired. Sign in again to resume encrypted sync.')
  }
  if (!retryResp.ok) {
    throw new Error(await extractErrorMessage(retryResp, 'Could not finish syncing after merging remote changes.'))
  }

  const retryData = (await retryResp.json()) as PutVaultResponse
  saveVaultSyncState({
    ...state,
    kdfSalt: remoteData.kdf_salt,
    revision: retryData.revision,
    lastSyncedAt: retryData.updated_at ?? Date.now(),
    syncedClotEntries: merged.observations.filter(o => isClotKind(o.kind)),
  })
  return { synced: true, revision: retryData.revision, mergedRemote: true }
}

export async function pullVaultUpdate(): Promise<PullVaultResult> {
  const state = readVaultSyncState()
  if (!state) return { unchanged: true }

  const resp = await apiRequest('/api/v1/vault', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${state.sessionToken}`,
      Accept: 'application/json',
      'If-None-Match': `"${state.revision}"`,
    },
  })

  if (resp.status === 304) {
    return { unchanged: true }
  }
  if (resp.status === 401) {
    clearVaultSyncState()
    throw new Error('Session expired. Sign in again to resume encrypted sync.')
  }
  if (resp.status === 404) {
    return { unchanged: true }
  }
  if (!resp.ok) {
    throw new Error(await extractErrorMessage(resp, 'Could not check for remote sync updates.'))
  }

  const remoteData = (await resp.json()) as RemoteVaultResponse
  const remoteSnapshot = await decryptVaultPayload(remoteData, state.vaultKey)
  const localSnapshot = buildLocalVaultSnapshot()
  const merged = mergeVaultSnapshots(localSnapshot, remoteSnapshot, state.syncedClotEntries)

  applyVaultSnapshotToLocal(merged)

  saveVaultSyncState({
    ...state,
    kdfSalt: remoteData.kdf_salt,
    revision: remoteData.revision,
    lastSyncedAt: remoteData.updated_at ?? Date.now(),
    syncedClotEntries: remoteSnapshot.observations.filter(o => isClotKind(o.kind)),
  })
  return { updated: true, revision: remoteData.revision }
}
