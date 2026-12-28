import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { readRecentOwnDispatch } from '../dispatches/assigned-dispatch.js'
import { writeTeamEvent } from '../dispatches/team-event.js'
import { writeReportEvent } from '../reports/report-event.js'
import {
  onceForResponder,
  responderCallable,
  type ResponderDeps,
} from '../shared/responder-callable.js'
import type { Ask } from './ask-team.js'
import { claimTeamPhoto, photoUploadId } from './claim-team-photo.js'

const schema = z
  .object({
    askId: z.uuid(),
    /** Missing for somebody who is on no job. */
    dispatchId: z.string().min(1).max(128).optional(),
    text: z.string().trim().min(1).max(500),
    photoUploadId: photoUploadId.optional(),
    /** When it was tapped. Without signal that can be long before it gets here. */
    saidAt: z.number().int().positive(),
    idempotencyKey: z.uuid(),
  })
  .strict()

type Deps = ResponderDeps<z.infer<typeof schema>>

interface Asked {
  collection: 'dispatches' | 'responders'
  id: string
  doc: DocumentData
  reportId: string | null
  /** The town of the incident. */
  municipalityId: string
  agencyId: string
}

async function readAsked(tx: Transaction, db: Firestore, deps: Deps): Promise<Asked> {
  const { dispatchId, actor, now } = deps
  if (dispatchId) {
    const own = { dispatchId, uid: actor.uid, now: now.toMillis() }
    const doc = await readRecentOwnDispatch(tx, db, own)
    const { reportId, assignedTo } = doc
    const municipalityId = (doc.municipalityId as string | undefined) ?? assignedTo.municipalityId
    const { agencyId } = assignedTo
    return { collection: 'dispatches', id: dispatchId, doc, reportId, municipalityId, agencyId }
  }
  const doc = (await tx.get(db.collection('responders').doc(actor.uid))).data()
  if (!doc) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Responder not found')
  const reportId = (doc.ask as Ask | undefined)?.reportId ?? null
  const report = reportId
    ? (await tx.get(db.collection('reports').doc(reportId))).data()
    : undefined
  return {
    ...{ collection: 'responders', id: actor.uid, doc, reportId },
    municipalityId: ((report ?? doc) as { municipalityId: string }).municipalityId,
    agencyId: doc.agencyId as string,
  }
}

function writeHistory(
  tx: Transaction,
  db: Firestore,
  asked: Asked,
  deps: Deps,
  event: { at: number; reason: string },
) {
  const { uid } = deps.actor
  if (deps.dispatchId) {
    writeTeamEvent(tx, db, {
      ...{ type: 'team_answered', dispatchId: deps.dispatchId, dispatch: asked.doc },
      ...{ actorUid: uid, ...event },
    })
  } else if (asked.reportId) {
    writeReportEvent(tx, db, {
      ...{ eventType: 'near_answered', reportId: asked.reportId, responderUid: uid },
      ...{ actor: uid, agencyId: asked.agencyId, ...event },
    })
  }
}

/** Nothing is written before the last read of the transaction. */
function readPhoto(tx: Transaction, db: Firestore, asked: Asked, deps: Deps) {
  const { photoUploadId, actor, now } = deps
  const { collection, id, reportId, municipalityId, agencyId } = asked
  if (!photoUploadId || !reportId) return undefined
  return claimTeamPhoto(tx, db, photoUploadId, {
    ...{ holder: { collection, id }, reportId, agencyId, municipalityId },
    ...{ responderUid: actor.uid, now: now.toMillis() },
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
      const ask = asked.doc.ask as Ask | undefined
      const isThis = ask?.id === askId
      // Two that waited for signal can arrive in any order. The newest one counts.
      if (isThis && at >= (ask.answer?.at ?? 0)) {
        const answer = { text, at, gotAt, ...(photoUploadId && { hasPhoto: true as const }) }
        tx.update(db.collection(asked.collection).doc(asked.id), { 'ask.answer': answer })
      }
      writeHistory(tx, db, asked, deps, { at, reason: isThis ? `${ask.words} ${text}` : text })
      return { status: 'answered' as const }
    }),
  )
}

export const answerAsk = responderCallable({ schema, core: answerAskCore })
