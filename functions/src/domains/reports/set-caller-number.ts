import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode, phoneToCallSchema } from '@bantayog/shared-validators'
import { isActiveTeamStatus } from '../dispatches/dispatch-scope.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { writeReportEvent } from './report-event.js'
import { reportInTown } from './town-report.js'

const schema = z
  .object({
    reportId: z.string().min(1).max(128),
    /** Null takes a wrong number out, so that nobody calls a stranger again. */
    phone: phoneToCallSchema.nullable(),
    idempotencyKey: z.uuid(),
  })
  .strict()

interface Numbers {
  contactPhone?: string | null
  /** The ones before it, newest first, to put one back. Erased together with it. */
  phonesBefore?: string[] | null
}

const MOST_KEPT = 3

/** One slip must not lose the only way to reach somebody on a roof. */
function changed({ contactPhone, phonesBefore }: Numbers, phone: string | null) {
  const all = [contactPhone, ...(phonesBefore ?? [])].filter((one) => one && one !== phone)
  const before = [...new Set(all)]
  // The oldest is the one they gave us themselves.
  const kept = before.filter((_, i) => i < MOST_KEPT - 1 || i === before.length - 1)
  return { contactPhone: phone, phonesBefore: kept }
}

/**
 * In an emergency the office calls. One wrong digit, or no number at all, and nobody can.
 * Whoever is going to them has a copy of the number, and gets the right one too.
 */
export async function setCallerNumberCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ reportId: string }> {
  const { reportId, phone, actor, now } = deps
  const privateRef = db.collection('report_private').doc(reportId)
  return onceForAdmin(db, 'setCallerNumber', deps, async () => {
    await db.runTransaction(async (tx) => {
      const [reportSnap, known, sent] = await Promise.all([
        tx.get(db.collection('reports').doc(reportId)),
        tx.get(privateRef),
        tx.get(db.collection('dispatches').where('reportId', '==', reportId)),
      ])
      const report = reportInTown(reportSnap, actor.claims)
      // They asked us to forget them. Nobody may write their number down again.
      if (!known.exists || report.submittedBy === 'citizen_deleted') {
        throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'Their data was deleted')
      }
      if ((known.get('contactPhone') ?? null) === phone) return
      const going = sent.docs.filter((one) => isActiveTeamStatus(one.data().status))
      const copies = await Promise.all(
        going.map(({ id }) => tx.get(db.collection('dispatch_contacts').doc(id))),
      )
      tx.update(privateRef, changed(known.data() as Numbers, phone))
      for (const copy of copies) if (copy.exists) tx.update(copy.ref, { phone })
      // Without the number: the history can be read by more people than it.
      writeReportEvent(tx, db, {
        eventType: phone ? 'number_set' : 'number_taken_out',
        ...{ reportId, actor: actor.uid, at: now.toMillis() },
      })
    })
    return { reportId }
  })
}

export const setCallerNumber = adminCallable({
  name: 'setCallerNumber',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: setCallerNumberCore,
})
