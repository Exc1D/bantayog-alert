import { initializeApp, type FirebaseApp } from 'firebase/app'
import { getAuth, connectAuthEmulator } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore'
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions'
import { getDatabase, connectDatabaseEmulator } from 'firebase/database'
import { initializeAppCheck, ReCaptchaV3Provider, CustomProvider } from 'firebase/app-check'

const USE_EMULATOR = import.meta.env.VITE_USE_EMULATOR === 'true'

const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
}

let _app: FirebaseApp | undefined

function getFirebaseApp(): FirebaseApp {
  _app ??= initializeApp(FIREBASE_CONFIG)
  return _app
}

export const app = getFirebaseApp()

const RECAPTCHA_SITE_KEY = import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined

if (USE_EMULATOR) {
  initializeAppCheck(app, {
    provider: new CustomProvider({
      getToken: () =>
        Promise.resolve({
          token: 'responder-emulator-app-check',
          expireTimeMillis: Date.now() + 60 * 60 * 1000,
        }),
    }),
    isTokenAutoRefreshEnabled: false,
  })
} else if (RECAPTCHA_SITE_KEY) {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  })
} else {
  console.warn(
    '[firebase] VITE_RECAPTCHA_SITE_KEY not set - App Check disabled. DO NOT USE IN PRODUCTION.',
  )
}

export const db = getFirestore(app)
export const auth = getAuth(app)
export const functions = getFunctions(app, 'asia-southeast1')
export const rtdb = getDatabase(app)

const FIRESTORE_EMULATOR_PORT = Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT ?? '8081')
/** Where the calls come from. Any answer from here, even "not found", means that there is a line. */
export const LINE_CHECK_URL = USE_EMULATOR
  ? `http://127.0.0.1:${String(FIRESTORE_EMULATOR_PORT)}/`
  : 'https://firestore.googleapis.com/'

if (USE_EMULATOR) {
  connectFirestoreEmulator(db, '127.0.0.1', FIRESTORE_EMULATOR_PORT)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
  connectDatabaseEmulator(rtdb, '127.0.0.1', 9000)
}
