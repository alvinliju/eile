import { NUMERIC_KINDS, VALID_OBSERVATION_KINDS } from './catalog.js'

// Compare calendar dates at UTC midnight so daylight saving never adds an hour.
export function today() {
  const now = new Date()
  return new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function daysBetween(start, end) {
  return (Date.parse(end) - Date.parse(start)) / 86400000
}

export function shiftMonth(month, amount) {
  const date = new Date(month + '-01')
  date.setUTCMonth(date.getUTCMonth() + amount)
  return date.toISOString().slice(0, 7)
}

export function periodOn(periods, day) {
  return periods.find(p => p.start <= day && day <= (p.end ?? p.start))
}

export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
    && value >= '0001-01-01' && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value
}

export function validateObservations(input, date, days) {
  if (!Array.isArray(input)) throw Error('Expected an array of observations.')
  if (![0, 30, 90, 365].includes(days)) throw Error('Unknown retention setting.')

  const seen = new Set()
  const rows = input.map(item => {
    const { day, kind, value } = item ?? {}
    if (!validDate(day)) throw Error('Check the observation date format.')
    if (!VALID_OBSERVATION_KINDS.has(kind)) throw Error('Unknown observation type.')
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
    return bounds ? { day, kind, value: Math.round(value * 100) / 100 } : { day, kind }
  })
  rows.sort((a, b) => b.day.localeCompare(a.day) || a.kind.localeCompare(b.kind))
  return rows.filter(o => !days || daysBetween(o.day, date) <= days)
}

export function validate(input, date, days) {
  if (!Array.isArray(input)) throw Error('Expected an array of periods.')
  if (![0, 30, 90, 365].includes(days)) throw Error('Unknown retention setting.')

  const rows = input.map(item => {
    const { start, end } = item ?? {}
    if (!validDate(start) || (end !== undefined && !validDate(end)))
      throw Error('Check the date format.')
    if (Object.keys(item).some(key => key !== 'start' && key !== 'end'))
      throw Error('Unexpected field in period.')
    if (end && end < start) throw Error('The end precedes the start.')
    if ((end ?? start) > date) throw Error('Choose today or earlier.')
    return end ? { start, end } : { start }
  })
  rows.sort((a, b) => b.start.localeCompare(a.start))
  for (let i = 1; i < rows.length; i++) {
    if ((rows[i].end ?? rows[i].start) >= rows[i - 1].start)
      throw Error('These periods overlap.')
  }
  return rows.filter(p => !days || daysBetween(p.end ?? p.start, date) <= days)
}

export function offsetDay(day, delta) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

export function formatDay(day, options = { month: 'short', day: 'numeric' }) {
  return new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
}
