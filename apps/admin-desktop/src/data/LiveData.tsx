import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  type QueryConstraint,
} from 'firebase/firestore'
import { db } from '../app/firebase'
import {
  OPEN_STATUSES,
  toHelpRequest,
  toIncident,
  toResponder,
  toTeam,
  type Agency,
  type HelpRequest,
  type Incident,
  type Responder,
  type Team,
} from '../lib/incidents'
import type { Scope } from '../lib/scope'
import { useLiveQuery } from './useLiveQuery'

interface Live {
  scope: Scope
  incidents: Incident[]
  /** Teams still working, and teams that said no or did not answer. */
  teams: Team[]
  teamsOn: (incidentId: string) => Team[]
  responders: Responder[]
  responder: (uid: string) => Responder | undefined
  agencies: Map<string, Agency>
  requests: HelpRequest[]
  ready: boolean
  /** True when something on screen may be out of date. */
  stale: boolean
}

const LiveContext = createContext<Live | null>(null)

export function useLive(): Live {
  const live = useContext(LiveContext)
  if (!live) throw new Error('useLive must be used inside LiveData')
  return live
}

const TEAM_STATUSES = [
  'pending',
  'accepted',
  'acknowledged',
  'en_route',
  'on_scene',
  'escalated',
  'declined',
  'needs_admin',
  'unable_to_complete',
  'timed_out',
]
const REQUEST_STATUSES = ['pending', 'accepted', 'declined']
const NO_TEAMS: Team[] = []

/** Limits a query to what this admin may read; the rules refuse anything wider. */
export function within(scope: Scope, fields: { town: string; agency: string }): QueryConstraint[] {
  if (scope.level === 'town') return [where(fields.town, '==', scope.townId)]
  if (scope.level === 'agency') return [where(fields.agency, '==', scope.agencyId)]
  return []
}

export const DISPATCH_FIELDS = { town: 'municipalityId', agency: 'assignedTo.agencyId' }

function useAgencies(): Map<string, Agency> {
  const [agencies, setAgencies] = useState<Map<string, Agency>>(() => new Map())
  useEffect(() => {
    let current = true
    getDocs(collection(db, 'agencies'))
      .then((snapshot) => {
        if (!current) return
        const entries = snapshot.docs.map((d): [string, Agency] => {
          const data = d.data()
          return [
            d.id,
            {
              id: d.id,
              name: typeof data.displayName === 'string' ? data.displayName : d.id,
              code: typeof data.shortCode === 'string' ? data.shortCode : 'OTHER',
            },
          ]
        })
        setAgencies(new Map(entries))
      })
      .catch((err: unknown) => {
        // Names fall back to the agency's ID, so nothing is blocked.
        console.error('[live] agencies', err)
      })
    return () => {
      current = false
    }
  }, [])
  return agencies
}

/**
 * What the citizen said about people at risk. It never changes after the
 * report is sent, so it is read once per incident instead of listened to.
 */
function useTriage(ids: string[]): (id: string) => unknown {
  const [triage, setTriage] = useState<Map<string, unknown>>(() => new Map())
  const asked = useRef(new Set<string>())
  const wanted = ids.join(',')
  useEffect(() => {
    for (const id of wanted.split(',')) {
      if (!id || asked.current.has(id)) continue
      asked.current.add(id)
      getDoc(doc(db, 'report_ops', id))
        .then((snapshot) => {
          setTriage((previous) => new Map(previous).set(id, snapshot.data()?.triage ?? null))
        })
        .catch((err: unknown) => {
          asked.current.delete(id)
          console.error('[live] report_ops', err)
        })
    }
  }, [wanted])
  return useCallback((id: string) => triage.get(id), [triage])
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine)
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

export function LiveData({ scope, children }: { scope: Scope; children: ReactNode }) {
  const key =
    scope.level === 'province'
      ? 'province'
      : scope.level === 'town'
        ? `town:${scope.townId}`
        : `agency:${scope.agencyId}`

  // Agencies cannot read reports. They see an incident through the request a
  // town sends them, or through the team they sent.
  const reports = useLiveQuery(
    scope.level === 'agency' ? null : `reports:${key}`,
    () =>
      query(
        collection(db, 'reports'),
        ...within(scope, { town: 'municipalityId', agency: '' }),
        where('status', 'in', OPEN_STATUSES),
      ),
    (id, data) => ({ id, data }),
  )
  const teams = useLiveQuery(
    `dispatches:${key}`,
    () =>
      query(
        collection(db, 'dispatches'),
        ...within(scope, DISPATCH_FIELDS),
        where('status', 'in', TEAM_STATUSES),
        orderBy('dispatchedAt', 'desc'),
        limit(300),
      ),
    toTeam,
  )
  const responders = useLiveQuery(
    `responders:${key}`,
    () =>
      query(
        collection(db, 'responders'),
        ...within(scope, { town: 'municipalityId', agency: 'agencyId' }),
      ),
    toResponder,
  )
  const requests = useLiveQuery(
    `requests:${key}`,
    () =>
      query(
        collection(db, 'agency_assistance_requests'),
        ...within(scope, { town: 'requestedByMunicipality', agency: 'targetAgencyId' }),
        // Only the province lacks an index for the status filter.
        ...(scope.level === 'province' ? [] : [where('status', 'in', REQUEST_STATUSES)]),
        orderBy('createdAt', 'desc'),
        limit(100),
      ),
    toHelpRequest,
  )

  const agencies = useAgencies()
  const online = useOnline()
  const triageOf = useTriage(reports.items.map((report) => report.id))

  const incidents = useMemo(
    () => reports.items.map(({ id, data }) => toIncident(id, data, triageOf(id))),
    [reports.items, triageOf],
  )
  const teamsByIncident = useMemo(() => {
    const map = new Map<string, Team[]>()
    for (const team of teams.items) {
      map.set(team.incidentId, [...(map.get(team.incidentId) ?? []), team])
    }
    return map
  }, [teams.items])
  const respondersById = useMemo(
    () => new Map(responders.items.map((responder) => [responder.uid, responder])),
    [responders.items],
  )

  const lists = [reports, teams, responders, requests]
  const ready = lists.every((list) => list.ready)
  const stale = !online || lists.some((list) => list.failed)

  const live = useMemo<Live>(
    () => ({
      scope,
      incidents,
      teams: teams.items,
      teamsOn: (id) => teamsByIncident.get(id) ?? NO_TEAMS,
      responders: responders.items,
      responder: (uid) => respondersById.get(uid),
      agencies,
      requests: requests.items,
      ready,
      stale,
    }),
    [
      scope,
      incidents,
      teams.items,
      teamsByIncident,
      responders.items,
      respondersById,
      agencies,
      requests.items,
      ready,
      stale,
    ],
  )

  return <LiveContext.Provider value={live}>{children}</LiveContext.Provider>
}
