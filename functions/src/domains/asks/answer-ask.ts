import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { writeReportEvent } from '../reports/report-event.js'
import {
  onceForResponder,
  responderCallable,
  type ResponderDeps,
} from '../shared/responder-callable.js'
import type { Ask } from './ask-nearby.js'
import { claimTeamPhoto, photoUploadId } from './claim-team-photo.js'

const schema = z
  .object({
    askId: z.uuid(),
    text: z.string().trim().min(1).max(500),
    photoUploadId: photoUploadId.optional(),
    /** When it was tapped. Without signal that can be long before it gets here. */
    saidAt: z.number().int().positive(),
    idempotencyKey: z.uuid(),
  })
  .strict()

type Deps = ResponderDeps<z.infer<typeof schema>>

interface Asked {
  ask?: Ask
  /** The town of the incident. */
  municipalityId: string
  agencyId: string
}

async function readAsked(tx: Transaction, db: Firestore, { actor }: Deps): Promise<Asked> {
  const doc = (await tx.get(db.collection('responders').doc(actor.uid))).data()
  if (!doc) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Responder not found')
  const { ask, municipalityId, agencyId } = doc as Asked
  const report = ask && (await tx.get(db.collection('reports').doc(ask.reportId))).data()
  return {
    ...{
      agencyId,
      municipalityId: (report as Asked | undefined)?.municipalityId ?? municipalityId,
    },
    ...(ask && { ask }),
  }
}

/** Nothing is written before the last read of the transaction. */
function readPhoto(
  tx: Transaction,
  db: Firestore,
  { ask, agencyId, municipalityId }: Asked,
  { photoUploadId, actor: { uid }, now }: Deps,
) {
  if (!photoUploadId || !ask) return undefined
  return claimTeamPhoto(tx, db, photoUploadId, {
    ...{ holder: { collection: 'responders', id: uid }, reportId: ask.reportId, agencyId },
    ...{ municipalityId, responderUid: uid, now: now.toMillis() },
  })
}

/**
 * One tap, or a photo. It goes with the question, where the office is looking. An answer
 * to a question that another one has replaced is still written in the history.
 */
export function answerAskCore(db: Firestore, deps: Deps): Promise<{ status: 'answered' }> {
  const { askId, photoUploadId, text, saidAt } = deps
  const gotAt = deps.now.toMillis()
  const at = Math.min(saidAt, gotAt)
  return onceForResponder(db, 'answerAsk', deps, () =>
    db.runTransaction(async (tx) => {
      const asked = await readAsked(tx, db, deps)
      const claimPhoto = await readPhoto(tx, db, asked, deps)
      claimPhoto?.()
      const { ask, agencyId } = asked
      if (!ask) return { status: 'answered' as const }
      const { uid } = deps.actor
      const isThis = ask.id === askId
      // Two that waited for signal can arrive in any order. The newest one counts.
      if (isThis && at >= (ask.answer?.at ?? 0)) {
        const answer = { text, at, gotAt, ...(photoUploadId && { hasPhoto: true as const }) }
        tx.update(db.collection('responders').doc(uid), { 'ask.answer': answer })
      }
      const reason = isThis ? `${ask.words} ${text}` : text
      writeReportEvent(tx, db, {
        ...{ eventType: 'near_answered', reportId: ask.reportId, responderUid: uid },
        ...{ actor: uid, agencyId, at, reason },
      })
      return { status: 'answered' as const }
    }),
  )
}

export const answerAsk = responderCallable({ schema, core: answerAskCore })
