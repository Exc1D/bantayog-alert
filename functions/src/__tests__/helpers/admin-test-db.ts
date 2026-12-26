import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'

/**
 * The same database class the functions run on. The rules-unit-testing one is
 * the browser SDK, whose transactions cannot run queries. Needs the emulator.
 */
export function adminTestDb(projectId: string): Firestore {
  const app =
    getApps().find((candidate) => candidate.name === projectId) ??
    initializeApp({ projectId }, projectId)
  return getFirestore(app)
}
