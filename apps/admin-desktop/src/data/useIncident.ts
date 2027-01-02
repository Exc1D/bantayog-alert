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
import { readPhotos, type MediaItem } from '../utils/media-fetch'
import { DISPATCH_FIELDS, useLive, within } from './LiveData'
import { useLiveQuery } from './useLiveQuery'
import { useOps } from './useOps'
import { useRead, type Read } from './useRead'

/** An incident that is not in the live list. Undefined while loading, null if it is gone. */
function useFurther(id: string, lookFurther: boolean): Incident | null | undefined {
  const [other, setOther] = useState<{ id: string; data: Record<string, unknown> | null }>()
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
  return useMemo(() => found && toLiveIncident(id, found, ops), [id, found, ops])
}

/** One incident, open or finished. Undefined while loading, null if it is gone. */
export function useIncident(id: string): Incident | null | undefined {
  const { incidents, ready } = useLive()
  const open = incidents.find((incident) => incident.id === id)
  // An incident that was just closed leaves the live list. Its page stays as it
  // was until the finished one is read, instead of starting over.
  const [last, setLast] = useState(open)
  if (open && open !== last) setLast(open)
  const further = useFurther(id, ready && !open)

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

export const usePhotos = (incidentId: string): Read<MediaItem[]> =>
  useRead(`photos/${incidentId}`, () => readPhotos(db, incidentId))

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
const ASK_AGAIN_MS = 2_000

/**
 * `at` is when they were there. Null when they do not share it. Without a line it
 * fails: that is not a "no".
 */
export async function readPlace(uid: string): Promise<(Place & { at: number }) | null> {
  try {
    const value: unknown = (await get(ref(rtdb, `responder_locations/${uid}`))).val()
    const { lat, lng, capturedAt } = (value ?? {}) as Partial<Place & { capturedAt: number }>
    const at = capturedAt ?? 0
    const recent = Date.now() - at < POSITION_MAX_AGE_MS
    return typeof lat === 'number' && typeof lng === 'number' && recent ? { lat, lng, at } : null
  } catch (err) {
    if (err instanceof Error && /permission/i.test(err.message)) return null
    throw err
  }
}

/**
 * Where these responders are, read once when an incident is opened. Listening
 * would cost a message for every step they take. Undefined until every answer is
 * in, however long that takes: half of the distances make the wrong one nearest.
 */
export function useWhereabouts(uids: string[], round: number): Map<string, Place> | undefined {
  const wanted = [...uids].sort().join(',')
  const [found, setFound] = useState<Map<string, Place>>()
  useEffect(() => {
    if (!wanted) return
    let current = true
    let again: ReturnType<typeof setTimeout> | undefined
    const known = new Map<string, Place>()
    const read = async (all: string[]) => {
      const failed: string[] = []
      await Promise.all(
        all.map(async (uid) => {
          try {
            const place = await readPlace(uid)
            if (place) known.set(uid, place)
          } catch {
            failed.push(uid)
          }
        }),
      )
      if (!current) return
      if (failed.length === 0) setFound(new Map(known))
      else again = setTimeout(() => void read(failed), ASK_AGAIN_MS)
    }
    void read(wanted.split(','))
    return () => {
      current = false
      clearTimeout(again)
    }
  }, [wanted, round])
  return found
}
