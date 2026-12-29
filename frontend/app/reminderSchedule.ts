import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import { localDateTime, periodOn, today } from './dates'
import { computeCycleEstimates } from './dayIndex'
import { checkReminderPermission } from './reminderPermission'
import { readReminderPreferences, type ReminderPreferences } from './reminders'
import { readHistory, readShowEstimates } from './storage'
import type { Period } from './types'

const reminderKind = 'eile-check-in'
const lastDeliveredKey = 'eile.lastReminderDelivered.v1'
const firstReminderId = 700_000_000

export function planReminders(periods: Period[], showEstimates: boolean, preferences: ReminderPreferences, now: Date) {
  if (preferences.status !== 'on') return []
  const day = today(now)
  const targets = new Set<string>()
  const expectedStart = showEstimates ? computeCycleEstimates(periods, day)?.nextPeriodStart : undefined
  if (expectedStart && expectedStart >= day && !periodOn(periods, expectedStart)) targets.add(expectedStart)
  if (preferences.frequency === 'period-days' && periodOn(periods, day)) targets.add(day)

  return Array.from(targets, target => ({
    id: firstReminderId + Number(target.replaceAll('-', '')),
    at: localDateTime(target, preferences.time),
    day: target,
  })).filter(({ at, day: target }) => Number.isFinite(at.getTime()) && today(at) === target)
}

export function isReminder(notification: Pick<LocalNotificationSchema, 'extra'>) {
  return notification.extra?.kind === reminderKind
}

let lastDeliveredId = 0

function readLastDeliveredId() {
  try {
    return Number(localStorage.getItem(lastDeliveredKey)) || 0
  } catch {
    return 0
  }
}

export function rememberDeliveredReminder(id: number) {
  lastDeliveredId = Math.max(lastDeliveredId, readLastDeliveredId(), id)
  try {
    localStorage.setItem(lastDeliveredKey, String(lastDeliveredId))
  } catch {
    // Keep the receipt in memory if device storage is unavailable.
  }
}

async function reconcileReminders() {
  const history = readHistory()
  const preferences = readReminderPreferences()
  const desired = 'periods' in history ? planReminders(history.periods, readShowEstimates(), preferences, new Date()) : []
  const [scheduled, delivered] = await Promise.all([
    LocalNotifications.getPending(),
    LocalNotifications.getAll({ state: 'TRIGGERED' }),
  ])
  const pending = scheduled.notifications.filter(isReminder)
  lastDeliveredId = Math.max(lastDeliveredId, readLastDeliveredId())
  const latestDelivered = delivered.notifications.filter(isReminder).map(({ id }) => id)
  const lastKnownDelivery = Math.max(lastDeliveredId, ...latestDelivered)
  if (lastKnownDelivery > lastDeliveredId) rememberDeliveredReminder(lastKnownDelivery)

  const allowed = desired.length > 0 && await checkReminderPermission() === 'granted'
  const targets = allowed ? desired.filter(({ id }) => id > lastDeliveredId) : []
  const matches = (entry: (typeof pending)[number], target: (typeof targets)[number]) =>
    entry.id === target.id && entry.extra?.at === target.at.getTime()

  const stale = pending.filter(entry => !targets.some(target => matches(entry, target)))
  if (stale.length) await LocalNotifications.cancel({ notifications: stale.map(({ id }) => ({ id })) })

  const toSchedule: LocalNotificationSchema[] = targets
    .filter(target => target.at.getTime() > Date.now() && !pending.some(entry => matches(entry, target)))
    .map(({ id, at }) => ({
      id,
      title: 'Eile',
      body: 'Time to check in.',
      extra: { kind: reminderKind, at: at.getTime() },
      schedule: { at, repeats: false, allowWhileIdle: true },
      foreground: true,
      autoCancel: true,
      isExactNotification: false,
    }))
  if (toSchedule.length) await LocalNotifications.schedule({ notifications: toSchedule })
}

let reminderQueue = Promise.resolve()

export function syncReminders() {
  const result = reminderQueue.then(reconcileReminders)
  reminderQueue = result.catch(() => {})
  return result
}
