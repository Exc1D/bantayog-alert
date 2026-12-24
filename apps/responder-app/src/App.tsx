import { useCallback, useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { AppRouter } from './routes'
import { AuthProvider, useAuth } from '@bantayog/shared-ui'
import { auth } from './app/firebase'
import { useRegisterFcmToken } from './hooks/useRegisterFcmToken'
import { useOwnDispatches } from './hooks/useOwnDispatches'
import { useResponderTelemetry } from './hooks/useResponderTelemetry'
import { VersionGate } from './components/VersionGate'
import { PrivacyNoticeModal } from './components/PrivacyNoticeModal'
import {
  PushPermissionBanner,
  type PushPermissionBannerPermission,
} from './components/PushPermissionBanner'

const PUSH_DISMISSAL_STORAGE_PREFIX = 'bantayog.responder.push-warning-dismissed'

interface DismissedPermissionState {
  uid: string
  permission: PushPermissionBannerPermission
}

function getPushPermissionWarning(): PushPermissionBannerPermission | null {
  if (typeof globalThis.Notification === 'undefined') return null
  const permission = globalThis.Notification.permission
  if (permission === 'denied' || permission === 'default') return permission
  return null
}

function getInitialPushPermissionWarning(): PushPermissionBannerPermission | null {
  const warning = getPushPermissionWarning()
  return warning === 'denied' ? warning : null
}

function getDismissalStorageKey(uid: string) {
  return `${PUSH_DISMISSAL_STORAGE_PREFIX}:${uid}`
}

function readPersistedDismissal(uid: string): PushPermissionBannerPermission | null {
  try {
    const value = globalThis.localStorage.getItem(getDismissalStorageKey(uid))
    return value === 'default' || value === 'denied' ? value : null
  } catch {
    return null
  }
}

function getDismissedPermission(
  uid: string,
  thisSession: DismissedPermissionState | null,
): PushPermissionBannerPermission | null {
  return thisSession?.uid === uid ? thisSession.permission : readPersistedDismissal(uid)
}

function persistDismissal(uid: string, permission: PushPermissionBannerPermission) {
  // Not remembered: a failed registration must warn again next time the app opens.
  if (permission === 'registration_failed') return
  try {
    globalThis.localStorage.setItem(getDismissalStorageKey(uid), permission)
  } catch {
    // The in-memory dismissal still prevents repeated warnings for this session.
  }
}

function clearPersistedDismissal(uid: string) {
  try {
    globalThis.localStorage.removeItem(getDismissalStorageKey(uid))
  } catch {
    // Storage may be unavailable in private browsing or restricted webviews.
  }
}

function isAuthenticationFlow() {
  if (typeof globalThis.location === 'undefined') return false
  return (
    globalThis.location.pathname === '/login' || globalThis.location.pathname === '/totp-enroll'
  )
}

export function FcmSetup() {
  const { user } = useAuth()
  const { register } = useRegisterFcmToken({
    responderDocPath: user ? `responders/${user.uid}` : '',
  })
  const [permissionWarning, setPermissionWarning] = useState<PushPermissionBannerPermission | null>(
    getInitialPushPermissionWarning,
  )
  const [dismissedPermission, setDismissedPermission] = useState<DismissedPermissionState | null>(
    null,
  )
  const [isRetryingPermission, setIsRetryingPermission] = useState(false)

  // Any failure must be shown: a responder who is not told believes that
  // dispatches will reach this phone.
  const warnCannotReceiveAlerts = useCallback(() => {
    setPermissionWarning(getPushPermissionWarning() ?? 'registration_failed')
  }, [])

  const registerAndTrackPermission = useCallback(async () => {
    const result = await register()
    if (result.token) {
      setPermissionWarning(null)
      setDismissedPermission(null)
      if (user) clearPersistedDismissal(user.uid)
      return
    }

    console.warn('Push registration failed:', result.error)
    warnCannotReceiveAlerts()
  }, [register, user, warnCannotReceiveAlerts])

  const setUpPush = useCallback(async (): Promise<void> => {
    if (Capacitor.isNativePlatform()) {
      return Promise.resolve()
        .then(() => registerAndTrackPermission())
        .catch((err: unknown) => {
          console.warn('Native push registration failed:', err)
          warnCannotReceiveAlerts()
        })
    }

    if (!('serviceWorker' in navigator)) {
      return Promise.resolve().then(warnCannotReceiveAlerts)
    }
    return navigator.serviceWorker
      .register('/firebase-messaging-sw.js')
      .then((registration) => {
        const config = {
          apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
          authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
          projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
          storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
          messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
          appId: import.meta.env.VITE_FIREBASE_APP_ID,
        }

        const requiredFields = [
          'apiKey',
          'authDomain',
          'projectId',
          'storageBucket',
          'messagingSenderId',
          'appId',
        ] as const
        for (const field of requiredFields) {
          if (!config[field]) {
            console.warn(`[FcmSetup] Missing Firebase config field: ${field}`)
            warnCannotReceiveAlerts()
            return
          }
        }

        let configSentPromise: Promise<void>

        if (registration.active) {
          registration.active.postMessage({
            type: 'FIREBASE_CONFIG',
            config,
          })
          configSentPromise = Promise.resolve()
        } else if (registration.installing) {
          const installingWorker = registration.installing
          configSentPromise = new Promise<void>((resolve) => {
            installingWorker.addEventListener('statechange', (event) => {
              const worker = event.target as ServiceWorker
              if (worker.state === 'activated') {
                worker.postMessage({ type: 'FIREBASE_CONFIG', config })
                resolve()
              }
            })
          })
        } else if (registration.waiting) {
          const waitingWorker = registration.waiting
          configSentPromise = new Promise<void>((resolve) => {
            waitingWorker.addEventListener('statechange', (event) => {
              const worker = event.target as ServiceWorker
              if (worker.state === 'activated') {
                worker.postMessage({ type: 'FIREBASE_CONFIG', config })
                resolve()
              }
            })
          })
        } else {
          configSentPromise = new Promise<void>((resolve) => {
            registration.addEventListener('updatefound', () => {
              const newWorker = registration.installing
              newWorker?.addEventListener('statechange', (event) => {
                const worker = event.target as ServiceWorker
                if (worker.state === 'activated') {
                  worker.postMessage({ type: 'FIREBASE_CONFIG', config })
                  resolve()
                }
              })
            })
          })
        }

        return configSentPromise.then(() => registerAndTrackPermission())
      })
      .catch((err: unknown) => {
        console.warn('SW registration failed:', err)
        warnCannotReceiveAlerts()
      })
  }, [registerAndTrackPermission, warnCannotReceiveAlerts])

  useEffect(() => {
    if (user) void setUpPush()
  }, [user, setUpPush])

  const currentDismissal = user ? getDismissedPermission(user.uid, dismissedPermission) : null
  const visiblePermissionWarning = permissionWarning === currentDismissal ? null : permissionWarning

  if (!user || isAuthenticationFlow() || !visiblePermissionWarning) return null

  return (
    <PushPermissionBanner
      permission={visiblePermissionWarning}
      isRetrying={isRetryingPermission}
      onDismiss={() => {
        persistDismissal(user.uid, visiblePermissionWarning)
        setDismissedPermission({ uid: user.uid, permission: visiblePermissionWarning })
      }}
      onRetry={async () => {
        clearPersistedDismissal(user.uid)
        setDismissedPermission(null)
        setIsRetryingPermission(true)
        try {
          // The whole setup, because the token request waits forever if the
          // service worker never started.
          await setUpPush()
        } finally {
          setIsRetryingPermission(false)
        }
      }}
    />
  )
}

function TelemetryProvider() {
  const { user } = useAuth()
  const { groups } = useOwnDispatches(user?.uid)
  const firstActive = groups.active[0]

  useResponderTelemetry(user?.uid, firstActive?.dispatchId, firstActive?.status)

  return null
}

function PrivacyGate() {
  const { user } = useAuth()
  if (!user) return null
  return <PrivacyNoticeModal uid={user.uid} />
}

export default function App() {
  return (
    <VersionGate>
      <AuthProvider auth={auth}>
        <PrivacyGate />
        <FcmSetup />
        <TelemetryProvider />
        <AppRouter />
      </AuthProvider>
    </VersionGate>
  )
}
