import { onCall, type CallableRequest, HttpsError } from 'firebase-functions/v2/https'
import { Firestore, Timestamp, type DocumentData } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { bantayogErrorToHttps, requireAuth } from '../shared/https-error.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { readRecentOwnDispatch } from '../dispatches/assigned-dispatch.js'
import { writeTeamEvent } from '../dispatches/team-event.js'

const triggerSosSchema = z
  .object({
    dispatchId: z.string().min(1).max(128),
    /** By the clock of the phone. The same press sent twice has the same time. */
    pressedAt: z.number().int().positive().optional(),
  })
  .strict()

export interface TriggerSosCoreDeps {
  dispatchId: string
  pressedAt?: number
  actor: { uid: string; claims: { role: string; municipalityId?: string } }
  now: Timestamp
}

/**
 * Open already, and this is the same press. A later press is a new call for help:
 * they said "I am safe", and now they are not.
 */
function officeHasIt(dispatch: DocumentData, pressedAt = 0): boolean {
  if (dispatch.sosTriggeredAt == null || dispatch.sosOpen === false) return false
  return pressedAt <= Number(dispatch.sosPressedAt ?? dispatch.sosTriggeredAt)
}

const alreadyOpen = () =>
  new BantayogError(
    BantayogErrorCode.FAILED_PRECONDITION,
    'SOS already triggered for this dispatch',
  )

export async function triggerSosCore(
  db: Firestore,
  deps: TriggerSosCoreDeps,
): Promise<{ status: 'sos_triggered'; dispatchId: string; at: number }> {
  const { dispatchId, pressedAt, actor, now } = deps
  const dispatchRef = db.collection('dispatches').doc(dispatchId)

  // A bad line sends one press many times. Those must not use up the tries of the next one.
  const known = (await dispatchRef.get()).data()
  const isTheirs = (known?.assignedTo as { uid?: string } | undefined)?.uid === actor.uid
  if (known && isTheirs && officeHasIt(known, pressedAt)) throw alreadyOpen()

  await enforceRateLimit(db, {
    key: `triggerSOS:${actor.uid}`,
    limit: 5,
    windowSeconds: 300,
    now,
  })

  return db.runTransaction(async (tx) => {
    const at = now.toMillis()
    const dispatch = await readRecentOwnDispatch(tx, db, { dispatchId, uid: actor.uid, now: at })

    // Once the office has answered, a second call for help must get through.
    if (officeHasIt(dispatch, pressedAt)) throw alreadyOpen()

    tx.update(dispatchRef, {
      sosTriggeredAt: at,
      // Stays true, whatever happens to the team, until an admin answers it.
      sosOpen: true,
      sosByUid: actor.uid,
      sosPressedAt: pressedAt ?? at,
      // Whoever looked at the last one has not seen this one.
      sosSeenAt: null,
      sosOutcome: null,
      lastStatusAt: at,
    })

    writeTeamEvent(tx, db, { type: 'sos', dispatchId, dispatch, actorUid: actor.uid, at })
    tx.set(db.collection('admin_notifications').doc(), {
      type: 'sos_triggered',
      dispatchId,
      responderUid: actor.uid,
      agencyId: dispatch.assignedTo.agencyId,
      municipalityId: dispatch.assignedTo.municipalityId,
      createdAt: at,
      read: false,
      schemaVersion: 1,
    })

    return { status: 'sos_triggered' as const, dispatchId, at }
  })
}

export const triggerSOS = onCall(
  {
    region: 'asia-southeast1',
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    timeoutSeconds: 10,
  },
  async (request: CallableRequest<unknown>) => {
    const actor = requireAuth(request, ['responder'])
    if (actor.claims.accountStatus !== 'active') {
      throw new HttpsError('permission-denied', 'account is not active')
    }

    const parsed = triggerSosSchema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    try {
      return await triggerSosCore(adminDb, {
        dispatchId: parsed.data.dispatchId,
        ...(parsed.data.pressedAt !== undefined && { pressedAt: parsed.data.pressedAt }),
        actor: {
          uid: actor.uid,
          claims: actor.claims as { role: string; municipalityId?: string },
        },
        now: Timestamp.now(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
