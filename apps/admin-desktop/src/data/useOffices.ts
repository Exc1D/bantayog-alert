import { collection, query, where } from 'firebase/firestore'
import { db } from '../app/firebase'
import { toOffice, type OfficeAccount, type OfficeRole } from '../lib/offices'
import { useLiveQuery } from './useLiveQuery'

const ROLES: OfficeRole[] = ['provincial_superadmin', 'municipal_admin', 'agency_admin']

/** Everybody who may sign in to this app. Only the province can read it. */
export function useOffices(): { items: OfficeAccount[]; ready: boolean; failed: boolean } {
  return useLiveQuery(
    'offices',
    () => query(collection(db, 'users'), where('role', 'in', ROLES)),
    toOffice,
  )
}
