import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { askedOn, calledAgain, type SaidByPhone } from './asked-all.js'
import { shownWith } from './citizen-talk.js'
import { writeReportEvent } from './report-event.js'
import { reportInTown } from './town-report.js'

const schema = z
  .object({
    /** The report of the person who was called. It may be joined into another one. */
    reportId: z.string().min(1).max(128),
    said: z.enum(['yes', 'no', 'unknown', 'no_pick_up', 'undo']),
    idempotencyKey: z.uuid(),
  })
  .strict()

const EVENTS: Record<SaidByPhone, Parameters<typeof writeReportEvent>[2]['eventType']> = {
  yes: 'said_needs_help',
  no: 'said_no_help',
  unknown: 'said_not_known',
  no_pick_up: 'did_not_pick_up',
  undo: 'said_by_mistake',
}

/**
 * The office calls first, because that is faster. What they say on the phone answers "Do you
 * still need help there?" like a tap does, and the next desk does not call them again.
 */
export function theySaidCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ reportId: string }> {
  const { reportId, said, actor, now } = deps
  const reports = db.collection('reports')
  return onceForAdmin(db, 'theySaid', deps, async () => {
    await db.runTransaction(async (tx) => {
      const report = reportInTown(await tx.get(reports.doc(reportId)), actor.claims)
      const shownId = shownWith(reportId, report)
      const shown = shownId === reportId ? report : (await tx.get(reports.doc(shownId))).data()
      const joined = await tx.get(reports.where('mergedInto', '==', shownId))
      const citizens = [
        { id: shownId, role: shown?.reporterRole as unknown },
        ...joined.docs.map((one) => ({ id: one.id, role: one.get('reporterRole') as unknown })),
      ].filter(({ role }) => role === 'citizen')
      const at = now.toMillis()
      tx.update(
        reports.doc(shownId),
        calledAgain(reportId, askedOn(shown), { said, at, others: citizens.map(({ id }) => id) }),
      )
      writeReportEvent(tx, db, {
        ...{ eventType: EVENTS[said], reportId: shownId, actor: actor.uid, at },
      })
    })
    return { reportId }
  })
}

export const theySaid = adminCallable({
  name: 'theySaid',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: theySaidCore,
})
