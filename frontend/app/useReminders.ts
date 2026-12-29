import { useCallback, useEffect, useEffectEvent, useState } from 'react'
import { App } from '@capacitor/app'
import { LocalNotifications } from '@capacitor/local-notifications'
import { supportsReminderPermission } from './reminderPermission'
import { isReminder, rememberDeliveredReminder, syncReminders } from './reminderSchedule'
import { reminderPreferencesEvent, reminderPreferencesKey } from './reminders'
import type { ReadHistoryResult } from './storage'

function localClockZone() {
  return `${Intl.DateTimeFormat().resolvedOptions().timeZone}:${new Date().getTimezoneOffset()}`
}

export function useReminders(history: ReadHistoryResult, showEstimates: boolean, onTap: () => void) {
  const [error, setError] = useState(false)
  const openToday = useEffectEvent(onTap)
  const sync = useCallback(() => {
    void syncReminders().then(() => setError(false), () => setError(true))
  }, [])

  useEffect(() => {
    if (!supportsReminderPermission) return
    let active = true
    let zone = localClockZone()

    const listeners = [
      LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
        if (!active || !isReminder(notification)) return
        rememberDeliveredReminder(notification.id)
        openToday()
      }),
      LocalNotifications.addListener('localNotificationReceived', notification => {
        if (isReminder(notification)) rememberDeliveredReminder(notification.id)
      }),
      App.addListener('resume', () => {
        zone = localClockZone()
        sync()
      }),
    ]
    for (const listener of listeners) void listener.catch(() => { if (active) setError(true) })

    function onStorage(event: StorageEvent) {
      if (event.key === reminderPreferencesKey || event.key === null) sync()
    }
    window.addEventListener(reminderPreferencesEvent, sync)
    window.addEventListener('storage', onStorage)
    const zoneTimer = window.setInterval(() => {
      if (document.hidden) return
      const current = localClockZone()
      if (current === zone) return
      zone = current
      sync()
    }, 30_000)

    return () => {
      active = false
      window.clearInterval(zoneTimer)
      window.removeEventListener(reminderPreferencesEvent, sync)
      window.removeEventListener('storage', onStorage)
      for (const listener of listeners) void listener.then(handle => handle.remove()).catch(() => {})
    }
  }, [sync])

  const snapshot = 'snapshot' in history ? history.snapshot : undefined
  const date = 'date' in history ? history.date : undefined
  useEffect(() => {
    if (supportsReminderPermission) sync()
  }, [snapshot, date, showEstimates, sync])

  return error
}
