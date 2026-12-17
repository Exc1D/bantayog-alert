import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getDatabase } from 'firebase-admin/database'

function readFirebaseConfig(): { projectId?: unknown; storageBucket?: unknown } {
  if (!process.env.FIREBASE_CONFIG) return {}
  try {
    return JSON.parse(process.env.FIREBASE_CONFIG) as {
      projectId?: unknown
      storageBucket?: unknown
    }
  } catch {
    // Malformed FIREBASE_CONFIG — treat as unset
    return {}
  }
}

function getConfiguredProjectId(): string | undefined {
  if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT
  if (process.env.GCP_PROJECT) return process.env.GCP_PROJECT
  const { projectId } = readFirebaseConfig()
  return typeof projectId === 'string' ? projectId : undefined
}

/**
 * The project's default Storage bucket: the one onMediaFinalize listens on.
 * Cloud Functions and the emulator both put it in FIREBASE_CONFIG. Never guess
 * it from the project ID: projects made since late 2024 get
 * `<id>.firebasestorage.app`, older ones `<id>.appspot.com`, and a signed URL
 * for the wrong bucket uploads a photo no trigger ever sees.
 */
export function getDefaultBucketName(): string {
  if (process.env.STORAGE_BUCKET) return process.env.STORAGE_BUCKET
  const { storageBucket } = readFirebaseConfig()
  if (typeof storageBucket === 'string' && storageBucket !== '') return storageBucket
  throw new Error(
    '[admin-init] No default storage bucket: FIREBASE_CONFIG has no storageBucket and STORAGE_BUCKET is unset.',
  )
}

function getFallbackAppConfig() {
  const emulatorHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST
  if (emulatorHost) {
    const projectId = getConfiguredProjectId()
    return { databaseURL: `http://${emulatorHost}?ns=${projectId ?? 'demo'}` }
  }
  if (process.env.VITEST) {
    console.warn('[admin-init] VITEST mode: using dummy RTDB URL. Emulator must be running.')
    return { databaseURL: 'http://127.0.0.1:9000?ns=demo' }
  }
  return undefined
}

const app = getApps()[0] ?? initializeApp(getFallbackAppConfig())

// Fail fast if project ID is missing or mismatched in production.
// Skipped in emulator, vitest, and test environments to allow ADC fallback.
const projectId = getConfiguredProjectId()
if (
  process.env.FUNCTIONS_EMULATOR !== 'true' &&
  !process.env.VITEST &&
  process.env.NODE_ENV !== 'test' &&
  !projectId
) {
  throw new Error(
    '[admin-init] CRITICAL: GCLOUD_PROJECT is not set and FIREBASE_CONFIG has no projectId. ' +
      'Refusing to initialize — this could connect to the wrong project.',
  )
}

export const adminAuth = getAuth(app)
export const adminDb = getFirestore(app)
export const rtdb = getDatabase(app)
