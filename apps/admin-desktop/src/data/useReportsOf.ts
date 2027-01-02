import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  query,
  where,
} from 'firebase/firestore'
import { db } from '../app/firebase'
import { DONE_STATUSES, toIncident, type Incident } from '../lib/incidents'
import { townName } from '../lib/scope'
import { useLive } from './LiveData'
import { useRead } from './useRead'

const AT_MOST = 10

const isOpen = ({ status }: Incident) => !DONE_STATUSES.includes(status)

interface ReportsOf {
  reports: Incident[]
  /** There can be older ones that are not in the list. */
  hasMore: boolean
}

async function read(phone: string, townId: string | undefined): Promise<ReportsOf> {
  const found = await getDocsFromServer(
    query(
      collection(db, 'report_private'),
      where('contactPhone', '==', phone),
      ...(townId ? [where('municipalityId', '==', townId)] : []),
      limit(AT_MOST),
    ),
  )
  const incidentOf = async (id: string) => {
    const snapshot = await getDocFromServer(doc(db, 'reports', id))
    return snapshot.exists() ? toIncident(id, snapshot.data()) : undefined
  }
  // A joined report lives on in another one, and that is the one to open.
  const shownFor = async (id: string) => {
    const own = await incidentOf(id)
    return own?.mergedInto ? incidentOf(own.mergedInto) : own
  }
  const shown = await Promise.all(found.docs.map(({ id }) => shownFor(id)))
  const all = new Map(shown.flatMap((one) => (one ? [[one.id, one] as const] : [])))
  const reports = [...all.values()].sort(
    (a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.reportedAt - a.reportedAt,
  )
  return { reports, hasMore: found.size === AT_MOST }
}

/**
 * Somebody calls: "I have reported already." What this number reported, open ones first.
 * Asked once for each whole number. An agency may not see whose number it is.
 */
export function useReportsOf(phone: string | null) {
  const { scope } = useLive()
  const townId = scope.level === 'town' ? scope.townId : undefined
  const isAsked = phone !== null && scope.level !== 'agency'
  const { value, failing } = useRead(isAsked ? `reports of ${phone}` : null, () =>
    read(phone ?? '', townId),
  )
  /** A town sees only its own reports, so "nobody" is true only there. */
  const where = townId ? ` in ${townName(townId)}` : ''
  return { ...{ isAsked, failing, where }, reports: value?.reports, hasMore: value?.hasMore }
}
