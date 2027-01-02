import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { collection, limit, orderBy, query, where, type QueryConstraint } from 'firebase/firestore'
import type { ShiftNote } from '@bantayog/shared-validators'
import { db } from '../app/firebase'
import {
  DONE_STATUSES,
  isWaitingForAnswer,
  OPEN_STATUSES,
  toHelpRequest,
  toLiveIncident,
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
import { withLine, type Line } from '../lib/line'
import { useLine } from './useLine'
import { useOps } from './useOps'
import { useLiveQuery } from './useLiveQuery'
import { useOfficeSeen } from './useOfficeSeen'

interface Live {
  scope: Scope
  incidents: Incident[]
  /** Finished, but the person who reported wrote to us since. */
  writtenAfter: Incident[]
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
  /** The same for each agency. Only those who ask them for help are told. */
  agenciesSeen: Record<string, number> | undefined
  /** What the last shifts of this office left for the next one, newest first. */
  notes: ShiftNote[]
  setNotes: (notes: ShiftNote[]) => void
  ready: boolean
  /** True when something on screen may be out of date. */
  stale: boolean
  line: Line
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
const REQUEST_STATUSES = ['pending', 'accepted', 'declined', 'withdrawn', 'fulfilled']
const NO_TEAMS: Team[] = []
const NOTHING: Around = { teams: [], requests: [], sos: [] }

/** Limits a query to what this admin may read; the rules refuse anything wider. */
export function within(scope: Scope, fields: { town: string; agency: string }): QueryConstraint[] {
  if (scope.level === 'town') return [where(fields.town, '==', scope.townId)]
  if (scope.level === 'agency') return [where(fields.agency, '==', scope.agencyId)]
  return []
}

export const DISPATCH_FIELDS = { town: 'municipalityId', agency: 'assignedTo.agencyId' }

const toAgency = (id: string, data: Record<string, unknown>): Agency => ({
  id,
  name: typeof data.displayName === 'string' ? data.displayName : id,
  code: typeof data.shortCode === 'string' ? data.shortCode : 'OTHER',
  ...(typeof data.contactPhone === 'string' && { phone: data.contactPhone }),
})

/** Empty until the server has answered. There is always at least one. */
function useAgencies(): Map<string, Agency> {
  const { items } = useLiveQuery('agencies', () => query(collection(db, 'agencies')), toAgency)
  return useMemo(() => new Map(items.map((agency) => [agency.id, agency])), [items])
}

const answerBy = (team: Team) => (isWaitingForAnswer(team) ? team.answerBy : undefined)
const expiresAt = (request: HelpRequest) =>
  request.status === 'pending' ? request.expiresAt : undefined

/** Asks for a sign of life the moment someone's time runs out, before anyone is called silent. */
function useCheckAtDeadline(deadlines: (number | undefined)[], heardAt: number, check: () => void) {
  const next = Math.min(...deadlines.map((at) => at ?? 0).filter((at) => at > heardAt))
  useEffect(() => {
    if (next === Infinity) return
    const timer = setTimeout(check, Math.max(0, next - Date.now()) + 300)
    return () => {
      clearTimeout(timer)
    }
  }, [next, check])
}

function keyOf(scope: Scope): string {
  if (scope.level === 'province') return 'province'
  return scope.level === 'town' ? `town:${scope.townId}` : `agency:${scope.agencyId}`
}

/** Everything this office may see, kept up to date by the server. */
function useLists(scope: Scope) {
  const key = keyOf(scope)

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
  // On its own, so that what a citizen writes about a finished incident is heard too.
  const written = useLiveQuery(
    scope.level === 'agency' ? null : `written:${key}`,
    () =>
      query(
        collection(db, 'reports'),
        ...within(scope, { town: 'municipalityId', agency: '' }),
        where('citizen.waits', '==', true),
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
  // The same for a call for help: it can get here together with "done", or after it.
  const help = useLiveQuery(
    `help:${key}`,
    () =>
      query(
        collection(db, 'dispatches'),
        ...within(scope, DISPATCH_FIELDS),
        where('helpOpen', '==', true),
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
  return { reports, written, teams, sos, help, responders, requests }
}

function gather(sent: Team[], asked: HelpRequest[], sos: Team[]): Map<string, Around> {
  const map = new Map<string, Around>()
  const at = (id: string) => {
    const found = map.get(id) ?? { teams: [], requests: [], sos: [] }
    map.set(id, found)
    return found
  }
  for (const team of sent) at(team.incidentId).teams.push(team)
  for (const request of asked) at(request.incidentId).requests.push(request)
  for (const team of sos) at(team.incidentId).sos.push(team)
  return map
}

interface Report {
  id: string
  data: Record<string, unknown>
}

/** What is open, and what is finished while its reporter still waits for us. */
function useIncidents(reports: Report[], written: Report[], isProvince: boolean) {
  const all = useMemo(
    () => [
      ...reports,
      ...written.filter(({ data }) => DONE_STATUSES.includes(String(data.status))),
    ],
    [reports, written],
  )
  const opsOf = useOps(all)
  return useMemo(() => {
    const known = all.map(({ id, data }) => ({
      ...toLiveIncident(id, data, opsOf(id)),
      ...(isProvince && { isAskedOfUs: true as const }),
    }))
    return {
      incidents: known.slice(0, reports.length),
      writtenAfter: known.slice(reports.length),
    }
  }, [all, opsOf, reports.length, isProvince])
}

export function LiveData({ scope, children }: { scope: Scope; children: ReactNode }) {
  const { reports, written, teams, sos, help, responders, requests } = useLists(scope)
  const agencies = useAgencies()
  const lists = [reports, written, teams, sos, help, responders, requests]
  // One list that is refused must not hide the others. Without any, nothing is known.
  const ready =
    lists.every((list) => list.ready || list.failed) &&
    [teams, responders, requests].some((list) => list.ready)
  const { heardAt, down, check } = useLine({
    cached: lists.some((list) => list.cached),
    active: ready,
  })
  const line = useMemo(() => ({ heardAt, down }), [heardAt, down])
  const stale = down || lists.some((list) => list.failed)
  const { seen, notes, setNotes } = useOfficeSeen(down)
  useCheckAtDeadline(
    [...teams.items.map(answerBy), ...requests.items.map(expiresAt)],
    heardAt,
    check,
  )
  const { incidents, writtenAfter } = useIncidents(
    reports.items,
    written.items,
    scope.level === 'province',
  )

  const sent = useMemo(() => withLine(teams.items, answerBy, line), [teams.items, line])
  const asked = useMemo(() => withLine(requests.items, expiresAt, line), [requests.items, line])
  const byIncident = useMemo(() => {
    const isSent = new Set(sent.map(({ dispatchId }) => dispatchId))
    const late = help.items.filter(({ dispatchId }) => !isSent.has(dispatchId))
    return gather([...sent, ...late], asked, sos.items)
  }, [sent, help.items, asked, sos.items])
  const respondersById = useMemo(
    () => new Map(responders.items.map((responder) => [responder.uid, responder])),
    [responders.items],
  )

  const live = useMemo<Live>(
    () => ({
      scope,
      incidents,
      writtenAfter,
      teams: sent,
      teamsOn: (id) => byIncident.get(id)?.teams ?? NO_TEAMS,
      sos: sos.items,
      around: (id) => byIncident.get(id) ?? NOTHING,
      responders: responders.items,
      responder: (uid) => respondersById.get(uid),
      agencies,
      requests: asked,
      townsSeen: seen?.towns,
      agenciesSeen: scope.level === 'agency' ? undefined : seen?.agencies,
      notes,
      setNotes,
      ready,
      stale,
      line,
    }),
    [
      scope,
      incidents,
      writtenAfter,
      sent,
      sos.items,
      byIncident,
      responders.items,
      respondersById,
      agencies,
      asked,
      seen,
      notes,
      setNotes,
      ready,
      stale,
      line,
    ],
  )

  return <LiveContext.Provider value={live}>{children}</LiveContext.Provider>
}
