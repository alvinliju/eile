import { Capacitor, type PermissionState } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

export const reminderPlatform = Capacitor.getPlatform()
export const supportsReminderPermission = reminderPlatform === 'android' || reminderPlatform === 'ios'

export async function checkReminderPermission(): Promise<PermissionState> {
  const { display } = await LocalNotifications.checkPermissions()
  if (reminderPlatform === 'android' && display === 'granted' && !(await LocalNotifications.areEnabled()).value) {
    return 'denied'
  }
  return display
}

export async function requestReminderPermission(): Promise<PermissionState> {
  const permission = await checkReminderPermission()
  if (permission !== 'prompt') return permission
  const { display } = await LocalNotifications.requestPermissions()
  return display
}
