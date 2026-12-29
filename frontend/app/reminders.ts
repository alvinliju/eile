export const reminderPreferencesKey = 'eile.reminders.v1'
export const reminderPreferencesEvent = 'eile:reminder-preferences'

export interface ReminderPreferences {
  status: 'off' | 'on' | 'paused'
  time: string
  frequency: 'expected-start' | 'period-days'
}

const defaults: ReminderPreferences = {
  status: 'off',
  time: '09:00',
  frequency: 'expected-start',
}

export function isReminderTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function readReminderPreferences(): ReminderPreferences {
  try {
    const stored = JSON.parse(localStorage.getItem(reminderPreferencesKey) ?? 'null')
    return {
      status: stored?.status === 'on' || stored?.status === 'paused' ? stored.status : defaults.status,
      time: isReminderTime(stored?.time) ? stored.time : defaults.time,
      frequency: stored?.frequency === 'period-days' ? stored.frequency : defaults.frequency,
    }
  } catch {
    return defaults
  }
}

export function writeReminderPreferences(change: Partial<ReminderPreferences>): ReminderPreferences {
  const next = { ...readReminderPreferences(), ...change }
  localStorage.setItem(reminderPreferencesKey, JSON.stringify(next))
  window.dispatchEvent(new Event(reminderPreferencesEvent))
  return next
}
