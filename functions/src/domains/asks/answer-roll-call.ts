import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  NEEDS_HELP,
  ROLL_CALLS,
  rollCallField,
  rollCallsOf,
  type RollCall,
} from '@bantayog/shared-validators'
import {
  onceForResponder,
  responderCallable,
  type ResponderDeps,
} from '../shared/responder-callable.js'

const ANSWERS: readonly string[] = Object.values(ROLL_CALLS).flatMap(({ answers }) => answers)

const schema = z
  .object({
    callId: z.uuid(),
    text: z.string().refine((text) => ANSWERS.includes(text), 'not an answer'),
    /** When it was tapped. Without signal that can be long before it gets here. */
    saidAt: z.number().int().positive(),
    idempotencyKey: z.uuid(),
  })
  .strict()

type Deps = ResponderDeps<z.infer<typeof schema>>

/**
 * An answer to a question that another one has replaced says nothing about the new one.
 * Only "I need help" always counts, whatever was asked since.
 */
const findAsked = (standing: RollCall[], { callId, text }: Deps): RollCall | undefined =>
  standing.find(({ id }) => id === callId) ?? (text === NEEDS_HELP ? standing[0] : undefined)

export function answerRollCallCore(db: Firestore, deps: Deps): Promise<{ status: 'answered' }> {
  const ref = db.collection('responders').doc(deps.actor.uid)
  const gotAt = deps.now.toMillis()
  const at = Math.min(deps.saidAt, gotAt)
  return onceForResponder(db, 'answerRollCall', deps, () =>
    db.runTransaction(async (tx) => {
      const call = findAsked(rollCallsOf((await tx.get(ref)).data()), deps)
      // Two that waited for signal can arrive in any order. The newest one counts.
      if (call && at >= (call.answer?.at ?? 0)) {
        tx.update(ref, { [`${rollCallField(call.kind)}.answer`]: { text: deps.text, at, gotAt } })
      }
      return { status: 'answered' as const }
    }),
  )
}

export const answerRollCall = responderCallable({ schema, core: answerRollCallCore })
