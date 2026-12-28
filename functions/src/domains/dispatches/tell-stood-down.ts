import type { DocumentData } from 'firebase-admin/firestore'
import type { DispatchIncident } from '@bantayog/shared-validators'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { describeIncident } from './dispatch-incident.js'

export interface StoodDown {
  dispatchId: string
  dispatch: DocumentData
}

/**
 * A team that is not told keeps driving. Call it after the change is saved: a
 * failed alert must never undo the decision, so this never throws.
 */
export async function tellStoodDown(
  { dispatchId, dispatch }: StoodDown,
  why: 'called_off' | 'someone_else' = 'called_off',
): Promise<void> {
  const uid = (dispatch.assignedTo as { uid?: string } | undefined)?.uid
  if (!uid) return
  const incident = dispatch.incident as DispatchIncident | undefined
  const notNeeded = 'You are not needed there any more.'
  try {
    await sendFcmToResponder({
      uid,
      title: why === 'called_off' ? 'Called off. You can stop.' : 'Someone else is going',
      body: incident ? `${describeIncident(incident)}. ${notNeeded}` : notNeeded,
      data: { kind: 'called_off', dispatchId, reportId: String(dispatch.reportId) },
    })
  } catch (err) {
    console.error('tellStoodDown failed:', err)
  }
}
