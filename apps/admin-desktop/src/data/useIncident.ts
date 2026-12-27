import { useEffect, useMemo, useState } from 'react'
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { get, ref } from 'firebase/database'
import { db, rtdb } from '../app/firebase'
import {
  isWaitingForAnswer,
  toLiveIncident,
  toTeam,
  type Incident,
  type Place,
  type Team,
} from '../lib/incidents'
import { withLine } from '../lib/line'
import { resolveReportMedia, type MediaItem } from '../utils/media-fetch'
import { DISPATCH_FIELDS, useLive, within } from './LiveData'
import { useLiveQuery } from './useLiveQuery'
import { useOps } from './useOps'

/** One incident, open or finished. Undefined while loading, null if it is gone. */
export function useIncident(id: string): Incident | null | undefined {
  const { incidents, ready } = useLive()
  const open = incidents.find((incident) => incident.id === id)
  const [other, setOther] = useState<{ id: string; data: Record<string, unknown> | null }>()
  const lookFurther = ready && !open
  // An incident that was just closed leaves the live list. Its page stays as it
  // was until the finished one is read, instead of starting over.
  const [last, setLast] = useState(open)
  if (open && open !== last) setLast(open)

  useEffect(() => {
    if (!lookFurther) return
    return onSnapshot(
      doc(db, 'reports', id),
      { includeMetadataChanges: true },
      (snapshot) => {
        // Not found in memory does not mean that it is gone.
        if (!snapshot.exists() && snapshot.metadata.fromCache) return
        setOther({ id, data: snapshot.data() ?? null })
      },
      () => {
        setOther({ id, data: null })
      },
    )
  }, [id, lookFurther])
  const found = other?.id === id ? other.data : undefined
  const opsOf = useOps(useMemo(() => (found ? [{ id, data: found }] : []), [id, found]))
  const ops = opsOf(id)
  const further = useMemo(() => found && toLiveIncident(id, found, ops), [id, found, ops])

  if (open) return open
  const before = last?.id === id ? last : undefined
  return further?.partial ? (before ?? further) : further === undefined ? before : further
}

/**
 * Every team ever sent to an incident, newest first. Until they are read, the
 * ones we know: nobody may be sent twice because the page is still loading.
 */
export function useTeamsSentTo(incidentId: string): Team[] {
  const { scope, line, teamsOn } = useLive()
  const { items, ready } = useLiveQuery(
    `teams:${incidentId}`,
    () =>
      query(
        collection(db, 'dispatches'),
        where('reportId', '==', incidentId),
        ...within(scope, DISPATCH_FIELDS),
      ),
    toTeam,
  )
  return useMemo(
    () =>
      withLine(
        [...(ready ? items : teamsOn(incidentId))].sort((a, b) => b.sentAt - a.sentAt),
        (team) => (isWaitingForAnswer(team) ? team.answerBy : undefined),
        line,
      ),
    [items, ready, teamsOn, incidentId, line],
  )
}

export function usePhotos(incidentId: string): { photos: MediaItem[]; failed: boolean } {
  const [loaded, setLoaded] = useState<{ id: string; photos: MediaItem[]; failed: boolean }>()
  useEffect(() => {
    let current = true
    void resolveReportMedia(db, [incidentId]).then(({ byReport, failedCount }) => {
      if (!current) return
      setLoaded({ id: incidentId, photos: byReport[incidentId] ?? [], failed: failedCount > 0 })
    })
    return () => {
      current = false
    }
  }, [incidentId])
  return loaded?.id === incidentId ? loaded : { photos: [], failed: false }
}

/** Reports that were joined into this one. Only equality filters, so no index is needed. */
export function useJoined(incident: Pick<Incident, 'id' | 'townId'>): Incident[] {
  const { id, townId } = incident
  const { items } = useLiveQuery(
    `joined:${id}`,
    () =>
      query(
        collection(db, 'reports'),
        where('mergedInto', '==', id),
        where('municipalityId', '==', townId),
      ),
    (reportId, data) => ({ id: reportId, data }),
  )
  const opsOf = useOps(items)
  return useMemo(
    () => items.map((report) => toLiveIncident(report.id, report.data, opsOf(report.id))),
    [items, opsOf],
  )
}

// An older position says where someone was, not where they are.
const POSITION_MAX_AGE_MS = 60 * 60_000
/** After this long people are listed without a distance. */
const GIVE_UP_MS = 8_000

/**
 * Where these responders are, read once when an incident is opened. Listening
 * would cost a message for every step they take.
 */
export function useWhereabouts(uids: string[], round: number): Map<string, Place> | undefined {
  const wanted = [...uids].sort().join(',')
  const [found, setFound] = useState<Map<string, Place>>()
  useEffect(() => {
    if (!wanted) return
    let current = true
    const reads = wanted.split(',').map(async (uid): Promise<[string, Place] | null> => {
      try {
        const value: unknown = (await get(ref(rtdb, `responder_locations/${uid}`))).val()
        const { lat, lng, capturedAt } = (value ?? {}) as Partial<Place & { capturedAt: number }>
        const recent = Date.now() - (capturedAt ?? 0) < POSITION_MAX_AGE_MS
        return typeof lat === 'number' && typeof lng === 'number' && recent
          ? [uid, { lat, lng }]
          : null
      } catch {
        // Not sharing a location is normal. They are listed without a distance.
        return null
      }
    })
    void Promise.all(reads).then((places) => {
      if (current) setFound(new Map(places.filter((place) => place !== null)))
    })
    const timer = setTimeout(() => {
      setFound((before) => before ?? new Map())
    }, GIVE_UP_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [wanted, round])
  return found
}
