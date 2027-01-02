import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { deleteToken, getMessaging, getToken } from 'firebase/messaging'
import { app } from '../app/firebase'

/** The server sends to this one. Android asks for the loudness here, once. */
const CALLS_CHANNEL = 'calls'
/** The browser can wait forever for a line. A warning must not. */
const PATIENCE_MS = 20_000

export type Permission = 'granted' | 'denied' | 'not_asked' | 'not_possible'

export async function pushPermission(): Promise<Permission> {
  if (Capacitor.isNativePlatform()) {
    const { receive } = await PushNotifications.checkPermissions()
    if (receive === 'granted' || receive === 'denied') return receive
    return 'not_asked'
  }
  // An iPhone has this only once the app is on the home screen.
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'not_possible'
  return Notification.permission === 'default' ? 'not_asked' : Notification.permission
}

/** Only after a tap: a browser may refuse a question that nobody asked for. */
export async function askPermission(): Promise<void> {
  if (Capacitor.isNativePlatform()) await PushNotifications.requestPermissions()
  else await Notification.requestPermission()
}

async function nativeToken(): Promise<string> {
  await PushNotifications.createChannel({
    ...{ id: CALLS_CHANNEL, name: 'Calls from the office' },
    ...{ importance: 5, visibility: 1, vibration: true, lights: true },
  })
  return new Promise((resolve, reject) => {
    void PushNotifications.addListener('registration', ({ value }) => {
      resolve(value)
    })
    void PushNotifications.addListener('registrationError', ({ error }) => {
      reject(new Error(error))
    })
    PushNotifications.register().catch(reject)
  })
}

async function webToken(): Promise<string> {
  const vapidKey = import.meta.env.VITE_FCM_VAPID_PUBLIC_KEY
  if (!vapidKey) throw new Error('VITE_FCM_VAPID_PUBLIC_KEY is missing in this build')
  const serviceWorkerRegistration = await navigator.serviceWorker.ready
  // Its replacement needs a server change first: https://github.com/Exc1D/bantayog-alert/issues/185
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  return getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration })
}

/** The address of this phone, for the server to ring. Fails when it cannot be rung. */
export function pushToken(): Promise<string> {
  const late = new Promise<never>((_, reject) => {
    setTimeout(() => {
      reject(new Error('no address for this phone in time'))
    }, PATIENCE_MS)
  })
  return Promise.race([Capacitor.isNativePlatform() ? nativeToken() : webToken(), late])
}

/** After signing out this phone must not ring for that person any more. */
export async function dropPushToken(): Promise<void> {
  if (Capacitor.isNativePlatform()) await PushNotifications.unregister()
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  else await deleteToken(getMessaging(app))
}

/** Somebody tapped the alert. On the web the service worker does this. */
export function onAlertTap(open: (path: string) => void): () => void {
  if (!Capacitor.isNativePlatform()) return () => undefined
  const listener = PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
    const { dispatchId, alertId } = (action.notification.data ?? {}) as Record<string, unknown>
    if (alertId) open('/alerts')
    else if (typeof dispatchId === 'string' && dispatchId && !dispatchId.includes('/')) {
      open(`/dispatches/${encodeURIComponent(dispatchId)}`)
    }
  })
  return () => {
    void listener.then((one) => one.remove())
  }
}
