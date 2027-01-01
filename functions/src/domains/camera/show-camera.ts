import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { readActiveAssignedDispatch } from '../dispatches/assigned-dispatch.js'
import { responderCallable, type ResponderDeps } from '../shared/responder-callable.js'

const common = { dispatchId: z.string().min(1).max(128), watchId: z.uuid() }
const schema = z.union([
  z.object({ ...common, answer: z.string().min(1).max(20_000) }).strict(),
  // Enough people are looking already, or this phone cannot show anything.
  z.object({ ...common, refused: z.enum(['busy', 'cannot']) }).strict(),
])

/**
 * The page of the office gives up after some 15 seconds and asks anew. A phone that was
 * closed finds the old question, and must not believe that somebody still looks.
 */
const OLD_MS = 20_000

/** The phone answers an office that wants to look. The office reads it on the dispatch. */
export async function showCameraCore(
  db: Firestore,
  deps: ResponderDeps<z.infer<typeof schema>>,
): Promise<{ status: 'told' | 'gone' }> {
  const { dispatchId, watchId, actor } = deps
  const answer = 'answer' in deps ? { answer: deps.answer } : { refused: deps.refused }
  return db.runTransaction(async (tx) => {
    const dispatch = await readActiveAssignedDispatch(db, tx, dispatchId, actor.uid)
    const { watch = {} } = dispatch as { watch?: Record<string, { at?: number }> }
    const asked = watch[watchId]
    if (!asked || deps.now.toMillis() - (asked.at ?? 0) > OLD_MS) return { status: 'gone' }
    tx.update(db.collection('dispatches').doc(dispatchId), {
      watch: { ...watch, [watchId]: { ...answer, at: deps.now.toMillis() } },
    })
    return { status: 'told' }
  })
}

export const showCamera = responderCallable({ schema, core: showCameraCore })
