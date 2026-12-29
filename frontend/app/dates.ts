import { NUMERIC_KINDS, VALID_OBSERVATION_KINDS } from './catalog'
import type { Observation, Period } from './types'

// Compare calendar dates at UTC midnight so daylight saving never adds an hour.
export function today(now = new Date()): string {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function localDateTime(day: string, time: string): Date {
  return new Date(`${day}T${time}:00`)
}

export function daysBetween(start: string, end: string): number {
  return (Date.parse(end) - Date.parse(start)) / 86400000
}

export function shiftMonth(month: string, amount: number): string {
  const date = new Date(month + '-01')
  date.setUTCMonth(date.getUTCMonth() + amount)
  return date.toISOString().slice(0, 7)
}

export function periodOn(periods: Period[], day: string): Period | undefined {
  return periods.find(p => p.start <= day && day <= (p.end ?? p.start))
}

export function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
    && value >= '0001-01-01' && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value
}

export function validateObservations(input: unknown, date: string, days: number): Observation[] {
  if (!Array.isArray(input)) throw Error('Expected an array of observations.')
  if (![0, 30, 90, 365].includes(days)) throw Error('Unknown retention setting.')

  const seen = new Set<string>()
  const rows: Observation[] = input.map((item: Record<string, unknown>) => {
    const { day, kind, value } = item ?? {}
    if (!validDate(day)) throw Error('Check the observation date format.')
    if (typeof kind !== 'string' || !VALID_OBSERVATION_KINDS.has(kind)) throw Error('Unknown observation type.')
    if (Object.keys(item).some(key => key !== 'day' && key !== 'kind' && key !== 'value'))
      throw Error('Unexpected field in observation.')
    if (day > date) throw Error('Choose today or earlier.')
    const bounds = NUMERIC_KINDS[kind]
    if (bounds) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < bounds.min || value > bounds.max)
        throw Error(`Enter a value between ${bounds.min} and ${bounds.max}.`)
    } else if (value !== undefined && value !== null) {
      throw Error('This observation does not accept a numeric value.')
    }
    const key = day + ':' + kind
    if (seen.has(key)) throw Error('Duplicate observation for that day.')
    seen.add(key)
    return bounds ? { day, kind, value: Math.round((value as number) * 100) / 100 } : { day, kind }
  })
  rows.sort((a, b) => b.day.localeCompare(a.day) || a.kind.localeCompare(b.kind))
  return rows.filter(o => !days || daysBetween(o.day, date) <= days)
}

export function validate(input: unknown, date: string, days: number): Period[] {
  if (!Array.isArray(input)) throw Error('Expected an array of periods.')
  if (![0, 30, 90, 365].includes(days)) throw Error('Unknown retention setting.')

  const rows: Period[] = input.map((item: Record<string, unknown>) => {
    const { start, end } = item ?? {}
    if (!validDate(start) || (end !== undefined && !validDate(end)))
      throw Error('Check the date format.')
    const endDate = end !== undefined ? (end as string) : undefined
    if (Object.keys(item).some(key => key !== 'start' && key !== 'end'))
      throw Error('Unexpected field in period.')
    if (endDate && endDate < start) throw Error('The end precedes the start.')
    if ((endDate ?? start) > date) throw Error('Choose today or earlier.')
    return endDate ? { start, end: endDate } : { start }
  })
  rows.sort((a, b) => b.start.localeCompare(a.start))
  for (let i = 1; i < rows.length; i++) {
    if ((rows[i].end ?? rows[i].start) >= rows[i - 1].start)
      throw Error('These periods overlap.')
  }
  return rows.filter(p => !days || daysBetween(p.end ?? p.start, date) <= days)
}

export function offsetDay(day: string, delta: number): string {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export function formatDay(
  day: string,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
): string {
  return new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
}
