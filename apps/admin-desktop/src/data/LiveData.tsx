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
import type { Around } from '../lib/troubles'
import type { Scope } from '../lib/scope'
import { useLiveQuery } from './useLiveQuery'
import { useOfficeSeen } from './useOfficeSeen'

interface Live {
  scope: Scope
  incidents: Incident[]
  /** Teams still working, and teams that said no or did not answer. */
  teams: Team[]
  teamsOn: (incidentId: string) => Team[]
  /** Teams with an SOS nobody has answered, whatever became of the team. */
  sos: Team[]
  /** Everything that was done about one incident. */
  around: (incidentId: string) => Around
  responders: Responder[]
  responder: (uid: string) => Responder | undefined
  agencies: Map<string, Agency>
  requests: HelpRequest[]
  /** When each town's office last had this app open. Only the province is told. */
  townsSeen: Record<string, number> | undefined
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
const REQUEST_STATUSES = ['pending', 'accepted', 'declined', 'fulfilled']
const NO_TEAMS: Team[] = []
const NOTHING: Around = { teams: [], requests: [], sos: [] }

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

type Fields = Record<string, unknown>

/**
 * The office's record of each report: who is at risk, and whether the pin is
 * right. Listening to it would cost a read for every change of status, so it is
 * read once, and once more whenever someone sets the place.
 */
function useOps(reports: { id: string; data: Fields }[]): (id: string) => Fields | undefined {
  const [ops, setOps] = useState<Map<string, Fields>>(() => new Map())
  const asked = useRef(new Set<string>())
  const wanted = reports
    .map(({ id, data }) => `${id} ${String(Number(data.placeSetAt ?? 0))}`)
    .join(',')
  useEffect(() => {
    for (const one of wanted.split(',')) {
      const [id] = one.split(' ')
      if (!id || asked.current.has(one)) continue
      asked.current.add(one)
      getDoc(doc(db, 'report_ops', id))
        .then((snapshot) => {
          setOps((previous) => new Map(previous).set(id, snapshot.data() ?? {}))
        })
        .catch((err: unknown) => {
          asked.current.delete(one)
          console.error('[live] report_ops', err)
        })
    }
  }, [wanted])
  return useCallback((id: string) => ops.get(id), [ops])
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
  // On its own, so it cannot leave the screen because the team was stopped,
  // replaced or finished. Only equality filters, so it needs no index.
  const sos = useLiveQuery(
    `sos:${key}`,
    () =>
      query(
        collection(db, 'dispatches'),
        ...within(scope, DISPATCH_FIELDS),
        where('sosOpen', '==', true),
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
  const townsSeen = useOfficeSeen(scope.level)
  const online = useOnline()
  const opsOf = useOps(reports.items)

  const incidents = useMemo(
    () => reports.items.map(({ id, data }) => toIncident(id, data, opsOf(id))),
    [reports.items, opsOf],
  )
  const byIncident = useMemo(() => {
    const map = new Map<string, Around>()
    const at = (id: string) => {
      const found = map.get(id) ?? { teams: [], requests: [], sos: [] }
      map.set(id, found)
      return found
    }
    for (const team of teams.items) at(team.incidentId).teams.push(team)
    for (const request of requests.items) at(request.incidentId).requests.push(request)
    for (const team of sos.items) at(team.incidentId).sos.push(team)
    return map
  }, [teams.items, requests.items, sos.items])
  const respondersById = useMemo(
    () => new Map(responders.items.map((responder) => [responder.uid, responder])),
    [responders.items],
  )

  const lists = [reports, teams, sos, responders, requests]
  const ready = lists.every((list) => list.ready)
  const stale = !online || lists.some((list) => list.failed)

  const live = useMemo<Live>(
    () => ({
      scope,
      incidents,
      teams: teams.items,
      teamsOn: (id) => byIncident.get(id)?.teams ?? NO_TEAMS,
      sos: sos.items,
      around: (id) => byIncident.get(id) ?? NOTHING,
      responders: responders.items,
      responder: (uid) => respondersById.get(uid),
      agencies,
      requests: requests.items,
      townsSeen,
      ready,
      stale,
    }),
    [
      scope,
      incidents,
      teams.items,
      sos.items,
      byIncident,
      responders.items,
      respondersById,
      agencies,
      requests.items,
      townsSeen,
      ready,
      stale,
    ],
  )

  return <LiveContext.Provider value={live}>{children}</LiveContext.Provider>
}
