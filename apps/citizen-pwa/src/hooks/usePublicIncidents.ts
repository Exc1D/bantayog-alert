import { useState, useEffect, useRef } from 'react'
import { collection, query, where, orderBy, limit } from 'firebase/firestore'
import { getStorage, ref, getDownloadURL } from 'firebase/storage'
import { db, hasFirebaseConfig } from '../services/firebase.js'
import { onConfirmedSnapshot } from '../services/confirmed-snapshot.js'
import type { PublicIncident, Filters } from '../components/MapTab/types.js'
import {
  filterPublicIncidentsByMunicipality,
  getPublicIncidentMediaCandidates,
  mapPublicIncidentData,
} from './public-incident-mapping.js'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_INCIDENTS = 100

async function resolveMediaUrls(
  incidentId: string,
  refs: string[],
  source: 'featured' | 'legacy',
): Promise<string[]> {
  const urls: string[] = []
  for (const mediaRef of refs) {
    try {
      const url = await getDownloadURL(ref(getStorage(), mediaRef))
      urls.push(url)
    } catch (e) {
      const label = source === 'featured' ? 'media' : 'path'
      const prefix = source === 'featured' ? 'featured media URL' : 'media URL'
      console.error(
        `Failed to resolve ${prefix} for incident ${incidentId}, ${label} ${mediaRef}`,
        e,
      )
    }
  }
  return urls
}

/**
 * Public incidents from the last `days` days, newest first. The municipality
 * filter is applied on the phone, after the list is capped.
 */
export function usePublicIncidents(
  filters: Filters,
  days = 30,
): {
  incidents: PublicIncident[]
  /** False until the server sent every incident in the window, uncapped. */
  isComplete: boolean
  /** When the server last answered, by this phone's clock. */
  checkedAt: number | null
  loading: boolean
  error: unknown
} {
  const firebaseConfigured = hasFirebaseConfig()
  const [incidents, setIncidents] = useState<PublicIncident[]>([])
  const [isComplete, setIsComplete] = useState(false)
  const [checkedAt, setCheckedAt] = useState<number | null>(null)
  const [loading, setLoading] = useState(firebaseConfigured)
  const [error, setError] = useState<unknown>(null)
  const versionRef = useRef(0)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError(null)
    setLoading(true)

    if (!firebaseConfigured) {
      setIncidents([])
      setLoading(false)
      return undefined
    }

    const cutoff = Date.now() - days * DAY_MS
    const q = query(
      collection(db(), 'reports'),
      where('visibilityClass', '==', 'public_alertable'),
      where('submittedAt', '>=', cutoff),
      orderBy('submittedAt', 'desc'),
      limit(MAX_INCIDENTS),
    )

    const unsub = onConfirmedSnapshot(
      q,
      (snap) => {
        const snapshotVersion = ++versionRef.current

        async function buildIncidents() {
          const all: PublicIncident[] = []
          for (const d of snap.docs) {
            const raw: unknown = d.data()
            const incident = mapPublicIncidentData(d.id, raw)
            if (!incident) {
              console.error('Skipping invalid public incident document', d.id)
              continue
            }
            const { featuredMediaIds, mediaRefs } = getPublicIncidentMediaCandidates(raw)
            let featuredMediaUrls: string[] = []
            if (featuredMediaIds.length > 0) {
              featuredMediaUrls = await resolveMediaUrls(d.id, featuredMediaIds, 'featured')
            }
            if (featuredMediaUrls.length === 0 && mediaRefs.length > 0) {
              featuredMediaUrls = await resolveMediaUrls(d.id, mediaRefs, 'legacy')
            }
            if (featuredMediaUrls.length > 0) {
              incident.featuredMediaUrls = featuredMediaUrls
            }
            all.push(incident)
          }
          const filtered = filterPublicIncidentsByMunicipality(all, filters.municipality)
          // Ignore stale snapshots
          if (versionRef.current !== snapshotVersion) return
          setError(null)
          setIncidents(filtered)
          setIsComplete(snap.docs.length < MAX_INCIDENTS)
          setCheckedAt(Date.now())
          setLoading(false)
        }
        void buildIncidents()
      },
      (err) => {
        versionRef.current += 1
        setError(err)
        setLoading(false)
      },
    )
    return () => {
      unsub()
    }
  }, [firebaseConfigured, filters.municipality, days])

  return { incidents, isComplete, checkedAt, loading, error }
}
