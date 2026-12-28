import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'
import type { DispatchDoc, DispatchStatus } from '@bantayog/shared-validators'
import { mirrorDispatchStatusToReportInTransaction } from '../reports/dispatch-report-mirror.js'
import { mapFcmResult } from '../ops/fcm-result.js'
import { sendFcmToCitizen } from '../ops/fcm-send.js'
import { writeDispatchStatusEvent } from './dispatch-status-event.js'

const IN_ORDER = ['accepted', 'acknowledged', 'en_route', 'on_scene', 'resolved']

/** Told twice: by a second tap, or by radio and then on the phone. Never a reason to say no. */
export const isAlreadyThere = (from: string, to: string) =>
  IN_ORDER.includes(from) && IN_ORDER.indexOf(from) >= IN_ORDER.indexOf(to)

const TIMES: Record<string, string> = {
  accepted: 'acceptedAt',
  acknowledged: 'acknowledgedAt',
  en_route: 'enRouteAt',
  on_scene: 'onSceneAt',
  resolved: 'resolvedAt',
}

interface MoveOn {
  dispatchId: string
  dispatch: Pick<DispatchDoc, 'status' | 'assignedTo' | 'reportId'>
  to: DispatchStatus
  summary?: string | undefined
  actor: { uid: string; role: string }
  at: number
  correlationId: string
  /** The office wrote it down, because the team said it by radio. */
  byRadio?: true
}

/** The team, the report and the history move together, whoever says that they moved. */
export async function moveOn(tx: Transaction, db: Firestore, move: MoveOn): Promise<void> {
  const { dispatchId, dispatch, to, summary, actor, at, correlationId, byRadio } = move
  const { reportId, assignedTo, status: from } = dispatch
  const by = { actorUid: actor.uid, actorRole: actor.role, correlationId }
  await mirrorDispatchStatusToReportInTransaction({
    ...{ db, tx, dispatchId, reportId, afterStatus: to, nowMillis: at, ...by },
  })
  const time = TIMES[to]
  const isYes = byRadio && ['pending', 'escalated'].includes(from) && to !== 'accepted'
  const patch: DocumentData = {
    ...{ status: to, statusUpdatedAt: at, lastStatusAt: at },
    ...(time && { [time]: at }),
    // "We are on the way" is a yes too.
    ...(isYes && { acceptedAt: at }),
    ...(to === 'resolved' && { resolutionSummary: summary }),
  }
  tx.update(db.collection('dispatches').doc(dispatchId), patch)
  writeDispatchStatusEvent(tx, db, {
    ...{ dispatchId, reportId, assignedTo, from, to, at, ...by },
    ...(byRadio && { byRadio }),
  })
}

function resolvedWords(summary: string | undefined): string {
  const words = summary?.trim()
  if (!words) return 'Your report has been marked resolved.'
  return `Resolution: ${words.length > 120 ? `${words.slice(0, 117)}...` : words}`
}

/** After the transaction. The citizen hears how it ended. */
export async function tellCitizenResolved(
  db: Firestore,
  about: { dispatchId: string; reportId: string; at: number; correlationId: string },
  summary: string | undefined,
): Promise<void> {
  const { reportId } = about
  const fcm = await sendFcmToCitizen({
    ...{ reportId, title: 'Your report was resolved', body: resolvedWords(summary) },
    data: { reportId },
  })
  // It has happened already: a history line that is missing must not undo it.
  try {
    await db.collection('report_events').add({
      ...{ type: 'notification_attempted', channel: 'push', audience: 'citizen', ...about },
      ...{ fcmResult: mapFcmResult(fcm), fcmWarnings: fcm.warnings, schemaVersion: 1 },
    })
  } catch (err) {
    console.error('[resolved] could not write down that the citizen was told', err)
  }
}
