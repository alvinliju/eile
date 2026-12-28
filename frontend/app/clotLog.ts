import type { Observation } from './types'

export const clotPresence = [
  { kind: 'blood_clots', label: 'Yes' },
  { kind: 'blood_clots_none', label: 'None' },
  { kind: 'blood_clots_unknown', label: 'Not sure' },
] as const

export const clotMeasurements = ['blood_clot_size_mm', 'blood_clot_count'] as const
const clotKinds = new Set<string>([...clotPresence.map(option => option.kind), ...clotMeasurements])

export function isClotKind(kind: string): boolean {
  return clotKinds.has(kind)
}

function groupClotEntries(entries: Observation[]): Map<string, Observation[]> {
  const byDay = new Map<string, Observation[]>()
  for (const entry of entries) {
    if (!isClotKind(entry.kind)) continue
    const group = byDay.get(entry.day) ?? []
    group.push(entry)
    byDay.set(entry.day, group)
  }
  return byDay
}

function sameClotEntries(entries: Observation[], baseline: Observation[]): boolean {
  return entries.length === baseline.length && entries.every(entry =>
    baseline.some(previous => previous.kind === entry.kind && previous.value === entry.value))
}

export function mergeClotEntries(
  local: Observation[], remote: Observation[], preferLocal: boolean, baseline?: Observation[],
): Observation[] {
  const localByDay = groupClotEntries(local)
  const remoteByDay = groupClotEntries(remote)
  const baselineByDay = groupClotEntries(baseline ?? [])
  const days = new Set([...localByDay.keys(), ...remoteByDay.keys()])
  return Array.from(days).flatMap(day => {
    const localEntries = localByDay.get(day) ?? []
    const remoteEntries = remoteByDay.get(day) ?? []
    const previous = baselineByDay.get(day) ?? []
    if (baseline) {
      if (sameClotEntries(localEntries, previous)) return remoteEntries
      if (sameClotEntries(remoteEntries, previous)) return localEntries
    } else {
      if (!localEntries.length) return remoteEntries
      if (!remoteEntries.length) return localEntries
    }
    return preferLocal ? localEntries : remoteEntries
  })
}

export function clotLogLabel(entries: Observation[]): string | null {
  const presence = clotPresence.find(option => entries.some(entry => entry.kind === option.kind))
  if (!presence) return null
  if (presence.kind !== 'blood_clots') return presence.label

  const size = entries.find(entry => entry.kind === 'blood_clot_size_mm')?.value
  const count = entries.find(entry => entry.kind === 'blood_clot_count')?.value
  return [
    'Yes',
    ...(size == null ? [] : [`largest approx. ${size} mm`]),
    ...(count == null ? [] : [`approx. ${count} ${count === 1 ? 'clot' : 'clots'}`]),
  ].join(', ')
}
