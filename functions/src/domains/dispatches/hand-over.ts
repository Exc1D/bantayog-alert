import {
  FieldValue,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore'
import {
  BantayogError,
  BantayogErrorCode,
  isTerminalReportStatus,
  type ReportStatus,
} from '@bantayog/shared-validators'
import { dispatchIncident } from './dispatch-incident.js'
import {
  answerDeadlineMs,
  isActiveTeamStatus,
  readActiveTeams,
  reportAfterTeamLeft,
  type ActiveTeam,
} from './dispatch-scope.js'
import {
  readResponderBrief,
  readSentPerson,
  writeDispatchContact,
  type ResponderBrief,
  type SentPerson,
} from './responder-brief.js'
import { tellStoodDown } from './tell-stood-down.js'
import { readTeamsInTrouble, writeMovedOn } from './moved-on.js'
import { openSosOf } from './team-event.js'

/**
 * Giving one person's job to someone else. The new person gets a dispatch of
 * their own and the first one stays as it was, so the office can always see who
 * was asked, when, and what they answered.
 */

interface Person {
  uid: string
  agencyId: string
  municipalityId: string
}

export interface HandOver {
  fromRef: DocumentReference
  from: DocumentData
  toRef: DocumentReference
  /** What this person did on the incident before, if anything. */
  earlier: DocumentData | undefined
  report: DocumentData | undefined
  brief: ResponderBrief
  person: SentPerson
  otherTeams: ActiveTeam[]
  /** Towns' requests the first person was sent for. */
  requests: DocumentReference[]
  /** Teams that could not go, whose place is now taken. */
  inTrouble: DocumentReference[]
}

/** Transaction reads: call before the transaction's first write. */
export async function readHandOver(
  tx: Transaction,
  db: Firestore,
  {
    fromRef,
    from,
    toUid,
    at,
  }: { fromRef: DocumentReference; from: DocumentData; toUid: string; at: number },
): Promise<HandOver> {
  const reportId = from.reportId as string
  const toRef = db.collection('dispatches').doc(reportId + '_' + toUid)
  const [earlierSnap, reportSnap, brief, person, otherTeams, requests, inTrouble] =
    await Promise.all([
      tx.get(toRef),
      tx.get(db.collection('reports').doc(reportId)),
      readResponderBrief(tx, db, reportId),
      readSentPerson(tx, db, toUid),
      readActiveTeams(tx, db, reportId, fromRef.id),
      tx.get(
        db
          .collection('agency_assistance_requests')
          .where('fulfilledByDispatchIds', 'array-contains', fromRef.id),
      ),
      readTeamsInTrouble(tx, db, reportId, at),
    ])
  const earlier = earlierSnap.data()
  if (isActiveTeamStatus(earlier?.status)) {
    throw new BantayogError(
      BantayogErrorCode.FAILED_PRECONDITION,
      'This responder is already on this incident',
    )
  }
  return {
    fromRef,
    from,
    toRef,
    earlier,
    report: reportSnap.data(),
    brief,
    person,
    otherTeams,
    requests: requests.docs.map((d) => d.ref),
    inTrouble,
  }
}

/** The incident follows the new team, unless another one is already ahead of it. */
function moveReport(
  tx: Transaction,
  db: Firestore,
  { fromRef, from, toRef, report, otherTeams }: HandOver,
  by: { at: number; actorUid: string; actorRole: string; correlationId: string },
): void {
  if (!report || isTerminalReportStatus(report.status as ReportStatus)) return
  if (otherTeams.length > 0 && report.currentDispatchId !== fromRef.id) return
  const next =
    otherTeams.length > 0
      ? reportAfterTeamLeft(otherTeams)
      : { status: 'assigned', currentDispatchId: toRef.id }
  tx.update(db.collection('reports').doc(from.reportId as string), {
    ...next,
    lastStatusAt: by.at,
    lastStatusBy: by.actorUid,
  })
  if (next.status === report.status) return
  const event = db.collection('report_events').doc()
  tx.set(event, {
    eventId: event.id,
    reportId: from.reportId,
    from: report.status ?? null,
    to: next.status,
    actor: by.actorUid,
    actorRole: by.actorRole,
    at: by.at,
    correlationId: by.correlationId,
    schemaVersion: 1,
  })
}

/** After the transaction. Whoever said no already knows. */
export async function tellReplaced({ fromRef, from }: HandOver): Promise<void> {
  if (!isActiveTeamStatus(from.status) && from.status !== 'needs_admin') return
  await tellStoodDown({ dispatchId: fromRef.id, dispatch: from }, 'someone_else')
}

export function writeHandOver(
  tx: Transaction,
  db: Firestore,
  handOver: HandOver,
  change: {
    to: Person
    at: number
    reason: 'admin_override' | 'deadline_exceeded'
    correlationId: string
    actorUid: string
    actorRole: string
    /** Who sent the new person. A handover nobody asked for keeps the first sender. */
    sentBy: Record<
      'dispatchedBy' | 'dispatchedByRole' | 'idempotencyKey' | 'idempotencyPayloadHash',
      unknown
    > & { sentByProvince?: true }
  },
): void {
  const { fromRef, from, toRef, earlier, report, brief, person, requests } = handOver
  const { to, at, reason, correlationId, actorUid, actorRole } = change
  const reportId = from.reportId as string
  const first = from.assignedTo as Partial<Person> | undefined
  const incident = dispatchIncident(report ?? {}, brief.place)
  const asked = [...((from.previouslyNotifiedResponderUids ?? []) as string[]), first?.uid]

  tx.set(toRef, {
    ...{ dispatchId: toRef.id, reportId, status: 'pending' },
    municipalityId: from.municipalityId ?? to.municipalityId,
    assignedTo: { uid: to.uid, agencyId: to.agencyId, municipalityId: to.municipalityId },
    person,
    ...{ dispatchedAt: at, statusUpdatedAt: at, lastStatusAt: at },
    ...change.sentBy,
    acknowledgementDeadlineAt: at + answerDeadlineMs(report, brief.lifeSafety),
    monitorLeaseAt: at,
    escalationCount: Number(from.escalationCount ?? 0) + 1,
    escalationReason: reason,
    previouslyNotifiedResponderUids: [...new Set(asked.filter((uid) => uid !== undefined))],
    correlationId,
    schemaVersion: 1,
    ...(brief.lifeSafety && { lifeSafety: brief.lifeSafety }),
    incident,
    ...openSosOf(earlier),
  })
  // Someone who said no, or never answered, keeps that. Everyone else was replaced.
  tx.update(fromRef, {
    ...(isActiveTeamStatus(from.status) && {
      status: 'superseded',
      supersededAt: at,
      supersededBy: actorUid,
      supersededReason: reason,
    }),
    replacedBy: { uid: to.uid, agencyId: to.agencyId },
    lastStatusAt: at,
  })
  writeMovedOn(tx, handOver.inTrouble, at, [fromRef.id, toRef.id])
  for (const request of requests) {
    if (first?.agencyId !== to.agencyId) break
    tx.update(request, { fulfilledByDispatchIds: FieldValue.arrayUnion(toRef.id) })
  }

  // The reporter's number follows the job, and leaves whoever had it before.
  const { reporterPhone, callerWords } = brief
  writeDispatchContact(tx, db, {
    dispatchRef: toRef,
    reportId,
    responderUid: to.uid,
    reporterPhone,
    callerWords,
  })
  if (first?.uid) {
    writeDispatchContact(tx, db, {
      dispatchRef: fromRef,
      reportId,
      responderUid: first.uid,
      reporterPhone: null,
      callerWords: null,
    })
  }
  moveReport(tx, db, handOver, { at, actorUid, actorRole, correlationId })

  tx.set(db.collection('dispatch_events').doc(), {
    type: 'escalation_attempted',
    dispatchId: toRef.id,
    fromDispatchId: fromRef.id,
    reportId,
    ...{ actorUid, actorRole },
    fromResponderUid: first?.uid ?? '',
    fromAgencyId: first?.agencyId ?? null,
    toResponderUid: to.uid,
    responderUid: to.uid,
    agencyId: to.agencyId,
    municipalityId: to.municipalityId,
    ...{ reason, at, correlationId },
    schemaVersion: 1,
  })
}
