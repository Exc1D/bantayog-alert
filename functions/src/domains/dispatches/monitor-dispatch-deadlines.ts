import { Transaction } from 'firebase-admin/firestore'
import { adminDb } from '../../admin-init.js'
import { getMonitorConfig, LEASE_EXPIRY_MS } from './monitor-config.js'
import { notifyReassignedResponder } from './notify-reassigned-responder.js'
import { answerDeadlineMs } from './dispatch-scope.js'
import { readResponderBrief, writeDispatchContact } from './responder-brief.js'
import { logDimension } from '@bantayog/shared-validators'

const log = logDimension('monitorDispatchDeadlines')
const ACTIVE_STATUSES = ['pending', 'accepted', 'acknowledged', 'en_route', 'on_scene']

interface FreeResponder {
  uid: string
  agencyId: string
  municipalityId: string
  lastActiveAt: number
}

interface DispatchData {
  status?: string
  reportId?: string
  assignedTo?: { uid: string; agencyId: string; municipalityId: string }
  escalationCount?: number
  previouslyNotifiedResponderUids?: string[]
  municipalityId?: string
  acknowledgementDeadlineAt?: number
}

interface Handover {
  dispatchId: string
  reportId: string
  to: FreeResponder
  correlationId: string
}

type Outcome = { needsAdmin: true; municipalityId?: string } | ({ needsAdmin: false } & Handover)

export interface MonitorDispatchDeadlinesDeps {
  now: number
  config: Awaited<ReturnType<typeof getMonitorConfig>>
}

function markDispatchNeedsAdmin(
  tx: Transaction,
  dispatchRef: FirebaseFirestore.DocumentReference,
  dispatchId: string,
  now: number,
  monitorRunId: string,
): void {
  tx.update(dispatchRef, {
    status: 'needs_admin',
    monitorLeaseAt: now,
    monitorRunId,
  })
}

function writeDeadlineExceededEvent(
  tx: Transaction,
  db: FirebaseFirestore.Firestore,
  dispatchId: string,
  assignedTo: { uid: string; agencyId: string; municipalityId: string },
  escalationCount: number,
  now: number,
): void {
  tx.set(db.collection('dispatch_events').doc(), {
    type: 'deadline_exceeded',
    dispatchId,
    responderUid: assignedTo.uid,
    agencyId: assignedTo.agencyId,
    municipalityId: assignedTo.municipalityId,
    escalationCount,
    at: now,
    correlationId: crypto.randomUUID(),
    schemaVersion: 1,
  })
}

function writeEscalationAttemptedEvent(
  tx: Transaction,
  db: FirebaseFirestore.Firestore,
  dispatchId: string,
  fromResponder: { uid: string; agencyId: string; municipalityId: string },
  toResponder: FreeResponder,
  now: number,
  correlationId: string,
): void {
  tx.set(db.collection('dispatch_events').doc(), {
    type: 'escalation_attempted',
    dispatchId,
    fromResponderUid: fromResponder.uid,
    toResponderUid: toResponder.uid,
    agencyId: toResponder.agencyId,
    municipalityId: toResponder.municipalityId,
    reason: 'deadline_exceeded',
    at: now,
    correlationId,
    schemaVersion: 1,
  })
}

/**
 * Responders in one municipality who can take a dispatch right now: marked
 * available, not already on a job, and with a phone we can alert. Handing over
 * to someone who would never hear about it only delays the admin.
 */
async function findFreeResponders(
  db: FirebaseFirestore.Firestore,
  municipalityId: string,
): Promise<FreeResponder[]> {
  const [responders, activeDispatches] = await Promise.all([
    db
      .collection('responders')
      .where('availabilityStatus', '==', 'available')
      .where('accountStatus', '==', 'active')
      .where('municipalityId', '==', municipalityId)
      .get(),
    db
      .collection('dispatches')
      .where('municipalityId', '==', municipalityId)
      .where('status', 'in', ACTIVE_STATUSES)
      .get(),
  ])
  const busy = new Set(
    activeDispatches.docs.map((doc) => (doc.data() as DispatchData).assignedTo?.uid),
  )

  return responders.docs.flatMap((doc) => {
    const data = doc.data() as {
      agencyId: string
      fcmTokens?: string[]
      lastTelemetryAt?: number
      updatedAt?: number
    }
    if (busy.has(doc.id) || !data.fcmTokens?.length) return []
    return {
      uid: doc.id,
      agencyId: data.agencyId,
      municipalityId,
      lastActiveAt: Math.max(data.lastTelemetryAt ?? 0, data.updatedAt ?? 0),
    }
  })
}

/** Same agency first, because it was chosen for this kind of emergency; then most recently active. */
function pickNextResponder(
  freeResponders: FreeResponder[],
  dispatch: DispatchData,
): FreeResponder | undefined {
  const agencyId = dispatch.assignedTo?.agencyId
  const alreadyAsked = new Set(dispatch.previouslyNotifiedResponderUids ?? [])
  alreadyAsked.add(dispatch.assignedTo?.uid ?? '')

  return freeResponders
    .filter((r) => r.municipalityId === dispatch.municipalityId && !alreadyAsked.has(r.uid))
    .sort(
      (a, b) =>
        Number(b.agencyId === agencyId) - Number(a.agencyId === agencyId) ||
        b.lastActiveAt - a.lastActiveAt,
    )[0]
}

/** The handover is already saved, so a failed alert is logged and must not stop the other dispatches. */
async function alertNewResponder(
  db: FirebaseFirestore.Firestore,
  handover: Handover,
  now: number,
): Promise<void> {
  try {
    await notifyReassignedResponder(db, {
      key: handover.correlationId,
      dispatchId: handover.dispatchId,
      reportId: handover.reportId,
      responder: handover.to,
      correlationId: handover.correlationId,
      nowMillis: now,
    })
  } catch (err) {
    log({
      severity: 'ERROR',
      code: 'monitor.notify_failed',
      message: err instanceof Error ? err.message : 'unknown',
      data: { dispatchId: handover.dispatchId, responderUid: handover.to.uid },
    })
  }
}

async function updateNeedsAdminAlerts(
  countByMunicipality: Map<string, number>,
  now: number,
): Promise<void> {
  const dateStr = new Date(now).toISOString().slice(0, 10)
  for (const [muniId, count] of countByMunicipality) {
    const alertRef = adminDb.collection('alerts').doc(muniId + '_' + dateStr)
    // Concrete read-then-set instead of FieldValue.increment: the monitor runs
    // single-instance, and Admin transforms break rules-unit-testing contexts.
    const existing = (await alertRef.get()).data() as { count?: number } | undefined
    await alertRef.set(
      {
        type: 'dispatch_deadline_exceeded',
        municipalityId: muniId,
        count: (existing?.count ?? 0) + count,
        lastUpdatedAt: now,
      },
      { merge: true },
    )
  }
}

export async function monitorDispatchDeadlinesCore(
  db: FirebaseFirestore.Firestore,
  deps: MonitorDispatchDeadlinesDeps,
): Promise<void> {
  const { now, config } = deps

  if (!config.autoEscalationEnabled) {
    log({
      severity: 'INFO',
      code: 'monitor.skipped',
      message: 'Auto-escalation disabled via kill switch',
    })
    return
  }

  const monitorRunId = crypto.randomUUID()

  const snap = await db
    .collection('dispatches')
    .where('status', '==', 'pending')
    .where('acknowledgementDeadlineAt', '<', now)
    .where('monitorLeaseAt', '<', now - LEASE_EXPIRY_MS)
    .orderBy('acknowledgementDeadlineAt')
    .limit(config.maxDispatchesPerRun)
    .get()

  const dispatchDocs = snap.docs

  if (dispatchDocs.length > config.circuitBreakerThreshold) {
    log({
      severity: 'WARNING',
      code: 'monitor.circuit_opened',
      message:
        'Found ' +
        String(dispatchDocs.length) +
        ' dispatches exceeding threshold ' +
        String(config.circuitBreakerThreshold),
    })
    return
  }

  const municipalityIds = [
    ...new Set(dispatchDocs.map((d) => (d.data() as { municipalityId: string }).municipalityId)),
  ]

  let freeResponders = (
    await Promise.all(
      municipalityIds
        .filter(Boolean)
        .map((municipalityId) => findFreeResponders(db, municipalityId)),
    )
  ).flat()

  let escalatedCount = 0
  let needsAdminCount = 0
  const needsAdminByMunicipality = new Map<string, number>()
  const tallyNeedsAdmin = (municipalityId: string | undefined): void => {
    needsAdminCount++
    // No municipality on the dispatch = no alert doc to target; still logged in totals.
    if (municipalityId === undefined) return
    needsAdminByMunicipality.set(
      municipalityId,
      (needsAdminByMunicipality.get(municipalityId) ?? 0) + 1,
    )
  }

  for (const dispatchDoc of dispatchDocs) {
    try {
      // Transaction returns outcome so tallying can happen once after commit
      const outcome = await db.runTransaction(
        // fallow-ignore-next-line complexity
        async (tx): Promise<Outcome | null> => {
          const dispatchRef = db.collection('dispatches').doc(dispatchDoc.id)
          const freshSnap = await tx.get(dispatchRef)
          if (!freshSnap.exists) return null

          const data = freshSnap.data() as DispatchData
          const assignedTo = data.assignedTo
          if (!assignedTo) return null

          if (
            data.status !== 'pending' ||
            data.acknowledgementDeadlineAt === undefined ||
            data.acknowledgementDeadlineAt >= now
          ) {
            return null
          }

          if ((data.escalationCount ?? 0) >= 1) {
            markDispatchNeedsAdmin(tx, dispatchRef, dispatchDoc.id, now, monitorRunId)
            writeDeadlineExceededEvent(
              tx,
              db,
              dispatchDoc.id,
              assignedTo,
              data.escalationCount ?? 0,
              now,
            )
            return {
              needsAdmin: true,
              ...(data.municipalityId ? { municipalityId: data.municipalityId } : {}),
            }
          }

          const responderSnap = await tx.get(db.collection('responders').doc(assignedTo.uid))
          if (
            !responderSnap.exists ||
            (responderSnap.data() as { accountStatus?: string }).accountStatus !== 'active'
          ) {
            markDispatchNeedsAdmin(tx, dispatchRef, dispatchDoc.id, now, monitorRunId)
            return {
              needsAdmin: true,
              ...(data.municipalityId ? { municipalityId: data.municipalityId } : {}),
            }
          }

          const candidate = pickNextResponder(freeResponders, data)
          if (!candidate) {
            markDispatchNeedsAdmin(tx, dispatchRef, dispatchDoc.id, now, monitorRunId)
            return {
              needsAdmin: true,
              ...(data.municipalityId ? { municipalityId: data.municipalityId } : {}),
            }
          }

          // Last read of the transaction: every write below must come after it.
          const reportId = data.reportId ?? ''
          const reportSnap = reportId
            ? await tx.get(db.collection('reports').doc(reportId))
            : undefined
          const brief = reportId ? await readResponderBrief(tx, db, reportId) : undefined

          const newEscalationCount = (data.escalationCount ?? 0) + 1
          const correlationId = crypto.randomUUID()

          tx.update(dispatchRef, {
            assignedTo: {
              uid: candidate.uid,
              agencyId: candidate.agencyId,
              municipalityId: candidate.municipalityId,
            },
            escalationCount: newEscalationCount,
            previouslyNotifiedResponderUids: Array.from(
              new Set([...(data.previouslyNotifiedResponderUids ?? []), assignedTo.uid]),
            ),
            escalationReason: 'deadline_exceeded',
            monitorLeaseAt: now,
            monitorRunId,
            status: 'pending',
            statusUpdatedAt: now,
            acknowledgementDeadlineAt:
              now + answerDeadlineMs(reportSnap?.data(), brief?.lifeSafety),
          })

          // The reporter's number follows the job, and leaves whoever had it before.
          if (brief) {
            writeDispatchContact(tx, db, {
              dispatchRef,
              reportId,
              responderUid: candidate.uid,
              reporterPhone: brief.reporterPhone,
            })
          }

          writeDeadlineExceededEvent(tx, db, dispatchDoc.id, assignedTo, newEscalationCount, now)
          writeEscalationAttemptedEvent(
            tx,
            db,
            dispatchDoc.id,
            assignedTo,
            candidate,
            now,
            correlationId,
          )

          return {
            needsAdmin: false,
            dispatchId: dispatchDoc.id,
            reportId,
            to: candidate,
            correlationId,
          }
        },
      )

      // Tally after transaction completes so retries don't double-count
      if (outcome?.needsAdmin) {
        tallyNeedsAdmin(outcome.municipalityId)
      } else if (outcome) {
        escalatedCount++
        // One new job each: a second missed dispatch must go to someone else.
        freeResponders = freeResponders.filter((r) => r.uid !== outcome.to.uid)
        await alertNewResponder(db, outcome, now)
      }
    } catch (err) {
      log({
        severity: 'ERROR',
        code: 'monitor.transaction_failed',
        message: err instanceof Error ? err.message : 'unknown',
      })
    }
  }

  if (needsAdminByMunicipality.size > 0) {
    await updateNeedsAdminAlerts(needsAdminByMunicipality, now)
  }

  log({
    severity: 'INFO',
    code: 'monitor.done',
    message:
      'Processed ' +
      String(dispatchDocs.length) +
      ' dispatches: ' +
      String(escalatedCount) +
      ' escalated, ' +
      String(needsAdminCount) +
      ' needs_admin',
  })
}

export async function monitorDispatchDeadlines(): Promise<void> {
  try {
    const config = await getMonitorConfig()
    await monitorDispatchDeadlinesCore(adminDb, { now: Date.now(), config })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    log({
      severity: 'ERROR',
      code: 'monitor.failed',
      message: `Monitor dispatch deadlines failed: ${message}`,
    })
    throw err
  }
}
