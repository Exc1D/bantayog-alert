import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore'
import { isActiveTeamStatus } from '../dispatches/dispatch-scope.js'

/**
 * A job can end in ten ways, and with every one of them the camera is off. What the phone
 * and the office needed to find each other goes with it.
 */
export async function forgetCameraOf(
  db: Firestore,
  dispatchId: string,
  dispatch: DocumentData | undefined,
): Promise<void> {
  if (!dispatch?.camera || isActiveTeamStatus(String(dispatch.status))) return
  await db.collection('dispatches').doc(dispatchId).update({
    camera: FieldValue.delete(),
    watch: FieldValue.delete(),
  })
}
