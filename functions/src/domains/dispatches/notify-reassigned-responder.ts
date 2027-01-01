import type { Firestore } from 'firebase-admin/firestore'
import type { DispatchDoc } from '@bantayog/shared-validators'
import { callAlert } from './dispatch-incident.js'
import { keepRinging } from './retry-fcm-delivery.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { mapFcmResult, type FcmResult } from '../ops/fcm-result.js'

export interface NotifyReassignedResponderInput {
  /** Stable per handover, so a retry overwrites its records instead of adding more. */
  key: string
  dispatchId: string
  reportId: string
  responder: { uid: string; agencyId: string | undefined; municipalityId: string | undefined }
  correlationId: string
  nowMillis: number
}

/** Alerts a responder who was just given someone else's dispatch, and records the result. */
export async function notifyReassignedResponder(
  db: Firestore,
  input: NotifyReassignedResponderInput,
): Promise<{ fcmResult: FcmResult; fcmWarnings: string[] }> {
  const { key, dispatchId, reportId, responder, correlationId, nowMillis } = input

  // As it was just saved for them, so the alert and the app say the same.
  const saved = await db.collection('dispatches').doc(dispatchId).get()
  const { incident, lifeSafety } = (saved.data() ?? {}) as Partial<DispatchDoc>
  const fcm = await sendFcmToResponder({
    uid: responder.uid,
    ...callAlert(incident, lifeSafety),
    data: { kind: 'call', dispatchId, reportId, correlationId },
  })
  const fcmResult = mapFcmResult(fcm)
  const fcmWarnings = fcm.warnings
  const notificationEventId = `${key}_notification`

  await db.collection('dispatch_events').doc(notificationEventId).set({
    type: 'notification_attempted',
    dispatchId,
    responderUid: responder.uid,
    agencyId: responder.agencyId,
    municipalityId: responder.municipalityId,
    fcmResult,
    fcmWarnings,
    at: nowMillis,
    correlationId,
    schemaVersion: 1,
  })

  await db.collection('dispatches').doc(dispatchId).update({ fcmResult, fcmWarnings })

  if (fcmResult !== 'no_token') {
    await keepRinging(db, { dispatchId, responderUid: responder.uid, at: nowMillis })
  }

  return { fcmResult, fcmWarnings }
}
