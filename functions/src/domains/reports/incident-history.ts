import type { DocumentData, Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  teamNewsSchema,
  type TeamNews,
} from '@bantayog/shared-validators'
import { ADMIN_ROLES, coversTown, type AdminClaims } from '../dispatches/dispatch-scope.js'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'
import { isSamePlace, placeOf, type Known, type KnownPlace } from './joined-reports.js'
import { millis, reportedAt } from './report-time.js'

const schema = z.object({ reportId: z.string().min(1).max(128) }).strict()

export interface HistoryLine {
  at: number
  /** What happened: a status, or the kind of event. The admin app words it. */
  what: string
  /** Who did it, by name. Missing for a citizen and for the system itself. */
  who?: string
  /** The responder it happened to. */
  team?: string
  /** The responder they were sent in place of. */
  insteadOf?: string
  agencyId?: string
  reason?: string
  /** How far the pin was moved. */
  movedKm?: number
  /** What it changed for the people who are going there. */
  news?: TeamNews[]
  /** What to send to get back the place as it was at this moment. */
  putBack?: PutBack
}

interface PutBack {
  change: string
  /** The last change there was, so that a later one is never undone unseen. */
  seen: string
  /** On the last change itself: takes that one back. */
  undo: boolean
}

type Entry = Omit<HistoryLine, 'who' | 'team' | 'insteadOf'> & {
  whoUid?: string
  teamUid?: string
  insteadOfUid?: string
  /** Whose agency they were from. */
  insteadOfAgency?: string
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

function entry(
  data: DocumentData,
  what: string,
  extra: { whoUid?: unknown; teamUid?: unknown } = {},
): Entry {
  const whoUid = text(extra.whoUid)
  const teamUid = text(extra.teamUid)
  const joined = typeof data.mergedCount === 'number' ? String(data.mergedCount) : undefined
  const reason = text(data.reason) ?? joined
  const agencyId = text(data.agencyId)
  return {
    at: millis(data.at),
    what,
    ...(whoUid && { whoUid }),
    ...(teamUid && { teamUid }),
    ...(reason && { reason }),
    ...(agencyId && { agencyId }),
  }
}

// The report follows its team, so these would say everything twice.
const FROM_THE_TEAM = ['assigned', 'acknowledged', 'en_route', 'on_scene', 'resolved']
const SAID_ELSEWHERE = ['report_submitted', ...FROM_THE_TEAM]

const newsOf = ({ news }: DocumentData) =>
  teamNewsSchema.options.filter((one) => Array.isArray(news) && news.includes(one))

function reportEntry(data: DocumentData, putBack?: PutBack): Entry | null {
  const what = text(data.eventType) ?? text(data.to)
  if (!what || SAID_ELSEWHERE.includes(what)) return null
  // Going back to 'verified' only says that the last team left.
  if (what === 'verified' && FROM_THE_TEAM.includes(String(data.from))) return null
  const news = newsOf(data)
  return {
    ...entry(data, what, { whoUid: data.actor, teamUid: data.responderUid }),
    ...(typeof data.movedKm === 'number' && { movedKm: data.movedKm }),
    ...(news.length > 0 && { news }),
    ...(putBack && { putBack }),
  }
}

/**
 * Every place it ever had can be put back, from the line where it got there: that
 * is what the next change took away. The last change has an undo instead. Each
 * place is offered once, and never the one it has now.
 */
function waysBack(events: DocumentData[], known: Known) {
  const seen = text(known.ops.placeEventId)
  const changes = events
    .filter((data) => data.before !== undefined)
    .sort((a, b) => millis(a.at) - millis(b.at))
  const last = changes.at(-1)
  const ways = new Map<string, PutBack>()
  if (!seen || last?.eventId !== seen) return ways
  const canUndo = last.eventType !== 'place_put_back'
  const offered = [placeOf(known)]
  if (canUndo) {
    ways.set(seen, { change: seen, seen, undo: true })
    offered.push(last.before as KnownPlace)
  }
  changes.forEach(({ eventId, before }, i) => {
    const place = before as KnownPlace
    if (offered.some((one) => isSamePlace(one, place))) return
    offered.push(place)
    const at = i === 0 ? CAME_IN : String(changes[i - 1]?.eventId)
    ways.set(at, { change: String(eventId), seen, undo: false })
  })
  return ways
}

const CAME_IN = 'came_in'

/** Every event says who it happened to, so nobody is ever credited with another's work. */
function teamEntries(reportId: string, events: DocumentData[]): Entry[] {
  return events.flatMap((data) => {
    if (data.type === 'escalation_attempted') {
      const insteadOfUid = text(data.fromResponderUid)
      const insteadOfAgency = text(data.fromAgencyId)
      return [
        {
          ...entry(data, 'handed_over', { whoUid: data.actorUid, teamUid: data.toResponderUid }),
          ...(insteadOfUid && { insteadOfUid }),
          ...(insteadOfAgency && { insteadOfAgency }),
        },
      ]
    }
    const what = data.type === 'status_changed' ? text(data.to) : text(data.type)
    if (!what || what.startsWith('notification')) return []
    // Events from before they named the responder say it only this way.
    const unnamed: unknown =
      data.actorRole === 'responder'
        ? data.actorUid
        : String(data.dispatchId).slice(reportId.length + 1)
    const teamUid: unknown = data.responderUid ?? unnamed
    return [entry(data, what, { whoUid: data.actorUid, teamUid })]
  })
}

const SAID_SILENT: readonly unknown[] = ['deadline_exceeded', 'needs_admin', 'timed_out']

/** Still no answer, or one that came after the time was up. */
function wasLate(team: DocumentData, deadline: number): boolean {
  if (['pending', ...SAID_SILENT].includes(String(team.status))) return true
  const stoppedAt: unknown = team.status === 'cancelled' ? team.lastStatusAt : team.supersededAt
  const endedAt = team.acceptedAt ?? team.acknowledgedAt ?? stoppedAt ?? team.statusUpdatedAt
  return Number(endedAt) > deadline
}

/**
 * Nobody writes anything down at the moment someone's time runs out, so their
 * silence is read from the dispatch itself.
 */
function silences(
  dispatches: { id: string; data: () => DocumentData }[],
  events: DocumentData[],
  now: number,
): Entry[] {
  return dispatches.flatMap((doc) => {
    const team = doc.data()
    const deadline = Number(team.acknowledgementDeadlineAt)
    const isSaid = events.some(
      (event) =>
        event.dispatchId === doc.id &&
        millis(event.at) >= Number(team.dispatchedAt) &&
        (SAID_SILENT.includes(event.type) || SAID_SILENT.includes(event.to)),
    )
    if (!(deadline <= now) || !wasLate(team, deadline) || isSaid) return []
    const { uid, agencyId } = (team.assignedTo ?? {}) as DocumentData
    return [entry({ at: deadline, agencyId }, 'deadline_exceeded', { teamUid: uid })]
  })
}

async function namesOf(db: Firestore, uids: string[]): Promise<Map<string, string>> {
  if (uids.length === 0) return new Map()
  const [users, responders] = await Promise.all(
    ['users', 'responders'].map((name) =>
      db.getAll(...uids.map((uid) => db.collection(name).doc(uid))),
    ),
  )
  const names = new Map<string, string>()
  for (const snap of [...(users ?? []), ...(responders ?? [])]) {
    const name = text(snap.data()?.displayName)
    // A citizen's name is never shown.
    if (name && snap.data()?.role !== 'citizen') names.set(snap.id, name)
  }
  return names
}

/** What the office and the citizen wrote to each other. */
const wordEntries = (talk: unknown): Entry[] =>
  (Array.isArray(talk) ? (talk as DocumentData[]) : []).map((one) =>
    entry(
      { at: one.at, reason: one.words },
      one.from === 'office' ? 'office_wrote' : 'citizen_wrote',
      { whoUid: one.byUid },
    ),
  )

function mayRead(claims: AdminClaims, report: DocumentData, agencyIds: unknown[]): boolean {
  return claims.role === 'agency_admin'
    ? Boolean(claims.agencyId) && agencyIds.includes(claims.agencyId)
    : coversTown(claims, report.municipalityId)
}

/**
 * Who did what and when, with names, oldest first. Read on the server because
 * no admin may read every other admin's account, and an agency sees only what
 * its own people did.
 */
export async function incidentHistoryCore(
  db: Firestore,
  { reportId, actor, now }: AdminDeps<z.infer<typeof schema>>,
): Promise<{ lines: HistoryLine[] }> {
  const about = (collection: string) =>
    db.collection(collection).where('reportId', '==', reportId).get()
  const [report, ops, known, reportEvents, dispatches, requests] = await Promise.all([
    db.collection('reports').doc(reportId).get(),
    db.collection('report_ops').doc(reportId).get(),
    db.collection('report_private').doc(reportId).get(),
    about('report_events'),
    about('dispatches'),
    about('agency_assistance_requests'),
  ])
  const data = report.data()
  if (!data) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found')
  const agencyIds = [
    ...dispatches.docs.map(
      (d): unknown => (d.data().assignedTo as DocumentData | undefined)?.agencyId,
    ),
    ...requests.docs.map((d): unknown => d.data().targetAgencyId),
  ]
  if (!mayRead(actor.claims, data, agencyIds)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not your incident')
  }

  const ids = dispatches.docs.map((d) => d.id)
  const teamEvents: DocumentData[] = []
  // Firestore takes 30 values in one "in".
  for (let i = 0; i < ids.length; i += 30) {
    const some = ids.slice(i, i + 30)
    const snap = await db.collection('dispatch_events').where('dispatchId', 'in', some).get()
    teamEvents.push(...snap.docs.map((d) => d.data()))
  }

  const ways = waysBack(
    reportEvents.docs.map((d) => d.data()),
    { report: data, ops: ops.data() ?? {} },
  )
  const cameIn = ways.get(CAME_IN)
  const takenBy = text(
    reportEvents.docs.map((d) => d.data()).find((one) => one.eventType === 'report_submitted')
      ?.actor,
  )
  const all = [
    ...reportEvents.docs.flatMap((d) => reportEntry(d.data(), ways.get(d.id)) ?? []),
    ...teamEntries(reportId, teamEvents),
    ...silences(dispatches.docs, teamEvents, now.toMillis()),
  ]
  const { role, agencyId } = actor.claims
  // An agency is not told who another agency had sent.
  const hideOthers = ({ insteadOfUid, ...line }: Entry): Entry =>
    insteadOfUid && line.insteadOfAgency === agencyId ? { ...line, insteadOfUid } : line
  const own: Entry[] =
    role === 'agency_admin'
      ? all.filter((line) => line.agencyId === agencyId).map(hideOthers)
      : [
          {
            at: reportedAt(data),
            what: 'report_submitted',
            ...(takenBy && takenBy !== 'system' && { whoUid: takenBy }),
            ...(cameIn && { putBack: cameIn }),
          },
          ...all,
          ...wordEntries(known.data()?.talk),
        ]
  const names = await namesOf(db, [
    ...new Set(
      own.flatMap((line) =>
        [line.whoUid, line.teamUid, line.insteadOfUid].filter((uid) => uid !== undefined),
      ),
    ),
  ])
  // Someone's silence comes before whoever was sent because of it.
  const first = ({ what }: Entry) => Number(what !== 'deadline_exceeded')
  const lines = own
    .sort((a, b) => a.at - b.at || first(a) - first(b))
    .map(({ whoUid, teamUid, insteadOfUid, insteadOfAgency: _, ...line }): HistoryLine => {
      const who = whoUid && names.get(whoUid)
      const team = teamUid && names.get(teamUid)
      const insteadOf = insteadOfUid && names.get(insteadOfUid)
      return {
        ...line,
        ...(who && { who }),
        ...(team && { team }),
        ...(insteadOf && { insteadOf }),
      }
    })
  return { lines }
}

export const incidentHistory = adminCallable({
  name: 'incidentHistory',
  roles: ADMIN_ROLES,
  schema,
  core: incidentHistoryCore,
})
