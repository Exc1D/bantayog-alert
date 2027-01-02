import { useSyncExternalStore } from 'react'
import {
  auth,
  ensureSignedIn,
  fns,
  hasFirebaseConfig,
  httpsCallable,
} from '../services/firebase.js'
import { readFromPhone, saveToPhone } from './phone-store.js'

/**
 * Whether this phone rings for warnings, and for news about reports sent from it.
 * `homeScreen`: an iPhone can, but only once the app is on its Home Screen.
 * `never`: this browser cannot.
 */
type Ringing = 'on' | 'off' | 'blocked' | 'homeScreen' | 'never'

const KEY = 'bantayog_ring'

/** What the server knows: the address of this phone, and who it rings for. */
interface Known {
  token: string
  uid: string
}

function known(): Known | null {
  const saved = readFromPhone(KEY) as Partial<Known> | null
  return typeof saved?.token === 'string' && typeof saved.uid === 'string'
    ? { token: saved.token, uid: saved.uid }
    : null
}

/** An iPad says that it is a Mac. */
const isApple = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

function ringing(): Ringing {
  if (!('Notification' in window)) return isApple() ? 'homeScreen' : 'never'
  if (!('serviceWorker' in navigator)) return 'never'
  if (Notification.permission === 'denied') return 'blocked'
  return Notification.permission === 'granted' && known() ? 'on' : 'off'
}

const listeners = new Set<() => void>()
const tellAll = () => {
  listeners.forEach((listener) => {
    listener()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // They come back from the settings of their phone, where they allowed it.
  window.addEventListener('focus', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('focus', listener)
  }
}

export const useRinging = () => useSyncExternalStore(subscribe, ringing)

const SLOW_MS = 10_000

/** Without it nothing rings while the app is closed. */
function worker(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(new Error('The service worker is not ready'))
      }, SLOW_MS)
    }),
  ])
}

async function addressOfPhone(): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see issue 185
  const { getMessaging, getToken } = await import('firebase/messaging')
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  return getToken(getMessaging(), {
    vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: await worker(),
  })
}

async function tellServer(): Promise<void> {
  const uid = await ensureSignedIn()
  const token = await addressOfPhone()
  if (!token) throw new Error('This phone has no address')
  const before = known()
  if (before?.token === token && before.uid === uid) return
  await httpsCallable(fns(), 'subscribeToAlerts')({ token })
  saveToPhone(KEY, { token, uid } satisfies Known)
  tellAll()
}

/** True only when the phone will really ring. */
export async function turnOnRinging(): Promise<boolean> {
  try {
    const permission = await Notification.requestPermission()
    tellAll()
    if (permission !== 'granted') return false
    await tellServer()
    return true
  } catch (err: unknown) {
    console.error('[ringing] not turned on', err)
    return false
  }
}

/** The server first. Else the switch says "off" and the phone still rings. */
export async function turnOffRinging(): Promise<void> {
  const before = known()
  if (!before) return
  try {
    await httpsCallable(fns(), 'unsubscribeFromAlerts')({ token: before.token })
  } catch (err: unknown) {
    // It rings for nobody there any more, so only the browser has to forget it.
    if (!String((err as { code?: unknown } | null)?.code).endsWith('permission-denied')) throw err
  }
  forgetRinging()
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- see issue 185
  const { deleteToken, getMessaging } = await import('firebase/messaging')
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  await deleteToken(getMessaging()).catch((err: unknown) => {
    console.warn('[ringing] the old address stays until the browser drops it', err)
  })
}

export function forgetRinging(): void {
  localStorage.removeItem(KEY)
  tellAll()
}

/**
 * The address of a phone changes by itself, and somebody else may sign in. Without this it
 * would go silent one day, and nobody would notice. Only for a phone that should ring.
 */
export function keepRinging(): () => void {
  if (!hasFirebaseConfig() || ringing() !== 'on') return () => undefined
  return auth().onAuthStateChanged(() => {
    if (ringing() !== 'on') return
    tellServer().catch((err: unknown) => {
      console.warn('[ringing] could not check if this phone still rings', err)
    })
  })
}
