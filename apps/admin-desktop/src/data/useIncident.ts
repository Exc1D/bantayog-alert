import { useEffect, useMemo, useState } from 'react'
import { collection, doc, getDoc, getDocs, onSnapshot, query, where } from 'firebase/firestore'
import { get, ref } from 'firebase/database'
import { db, rtdb } from '../app/firebase'
import {
  toIncident,
  toMillis,
  toTeam,
  type Incident,
  type Place,
  type Team,
} from '../lib/incidents'
import { resolveReportMedia, type MediaItem } from '../utils/media-fetch'
import { DISPATCH_FIELDS, useLive, within } from './LiveData'
import { useLiveQuery } from './useLiveQuery'

/** One incident, open or finished. Undefined while loading, null if it is gone. */
export function useIncident(id: string): Incident | null | undefined {
  const { incidents, ready } = useLive()
  const open = incidents.find((incident) => incident.id === id)
  const [other, setOther] = useState<{ id: string; incident: Incident | null }>()
  const lookFurther = ready && !open

  useEffect(() => {
    if (!lookFurther) return
    let current = true
    let stop: (() => void) | undefined
    const listen = (triage: unknown) => {
      if (!current) return
      stop = onSnapshot(
        doc(db, 'reports', id),
        (snapshot) => {
          const data = snapshot.data()
          setOther({ id, incident: data ? toIncident(id, data, triage) : null })
        },
        () => {
          setOther({ id, incident: null })
        },
      )
    }
    getDoc(doc(db, 'report_ops', id)).then(
      (snapshot) => {
        listen(snapshot.data()?.triage)
      },
      () => {
        listen(undefined)
      },
    )
    return () => {
      current = false
      stop?.()
    }
  }, [id, lookFurther])

  return open ?? (other?.id === id ? other.incident : undefined)
}

/** Every team ever sent to an incident, newest first. */
export function useTeamsSentTo(incidentId: string): Team[] {
  const { scope } = useLive()
  const { items } = useLiveQuery(
    `teams:${incidentId}`,
    () =>
      query(
        collection(db, 'dispatches'),
        where('reportId', '==', incidentId),
        ...within(scope, DISPATCH_FIELDS),
      ),
    toTeam,
  )
  return useMemo(() => [...items].sort((a, b) => b.sentAt - a.sentAt), [items])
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

export interface HistoryLine {
  at: number
  kind: 'report' | 'team'
  to: string
  reason?: string
}

/** Who did what and when, read only when someone opens the history. */
export async function loadHistory(incidentId: string): Promise<HistoryLine[]> {
  const about = where('reportId', '==', incidentId)
  const [reports, teams] = await Promise.all([
    getDocs(query(collection(db, 'report_events'), about)),
    getDocs(query(collection(db, 'dispatch_events'), about)),
  ])
  const line = (kind: HistoryLine['kind']) => (d: { data: () => Record<string, unknown> }) => {
    const data = d.data()
    const reason = typeof data.reason === 'string' ? data.reason : undefined
    return {
      at: toMillis(data.at),
      kind,
      to: typeof data.to === 'string' ? data.to : '',
      ...(reason !== undefined && { reason }),
    }
  }
  return [...reports.docs.map(line('report')), ...teams.docs.map(line('team'))]
    .filter((entry) => entry.to !== '')
    .sort((a, b) => a.at - b.at)
}

// An older position says where someone was, not where they are.
const POSITION_MAX_AGE_MS = 60 * 60_000
const NOWHERE = new Map<string, Place>()

/**
 * Where these responders are, read once when an incident is opened. Listening
 * would cost a message for every step they take.
 */
export function useWhereabouts(uids: string[], round: number): Map<string, Place> {
  const wanted = [...uids].sort().join(',')
  const [found, setFound] = useState<Map<string, Place>>(NOWHERE)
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
    return () => {
      current = false
    }
  }, [wanted, round])
  return found
}
