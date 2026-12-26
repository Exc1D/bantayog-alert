import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { coversTown } from '../dispatches/dispatch-scope.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { writeReportEvent } from './report-event.js'
import { reportedAt } from './report-time.js'

const schema = z
  .object({
    reportId: z.string().min(1).max(128),
    idempotencyKey: z.uuid(),
  })
  .strict()

const photosOf = (report: Record<string, unknown> | undefined): string[] =>
  Array.isArray(report?.mediaRefs)
    ? report.mediaRefs.filter((ref): ref is string => typeof ref === 'string')
    : []

/**
 * Undoes one join. The report goes back to "Needs checking" as its own
 * incident, because whoever joined it was wrong about it once already.
 */
export function separateReportCore(db: Firestore, deps: AdminDeps<z.infer<typeof schema>>) {
  const { reportId, actor } = deps
  return onceForAdmin(db, 'separateReport', deps, () =>
    db.runTransaction(async (tx) => {
      const ref = db.collection('reports').doc(reportId)
      const opsRef = db.collection('report_ops').doc(reportId)
      const [snap, opsSnap] = await Promise.all([tx.get(ref), tx.get(opsRef)])
      const report = snap.data()
      if (!report) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found')
      if (!coversTown(actor.claims, report.municipalityId)) {
        throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Report not in your municipality')
      }
      if (report.status !== 'merged_as_duplicate' || typeof report.mergedInto !== 'string') {
        throw new BantayogError(
          BantayogErrorCode.FAILED_PRECONDITION,
          'This report is not joined to another',
        )
      }
      const keptRef = db.collection('reports').doc(report.mergedInto)
      const [keptSnap, joined] = await Promise.all([
        tx.get(keptRef),
        tx.get(db.collection('reports').where('mergedInto', '==', keptRef.id)),
      ])
      const kept = keptSnap.data()
      const at = deps.now.toMillis()

      tx.update(ref, {
        status: 'new',
        mergedInto: FieldValue.delete(),
        lastStatusAt: at,
        lastStatusBy: actor.uid,
      })
      if (opsSnap.exists) tx.update(opsRef, { status: 'new', updatedAt: at })
      const itsPhotos = photosOf(report)
      if (kept) {
        const others = joined.docs.filter((d) => d.id !== reportId).map((d) => reportedAt(d.data()))
        const own = reportedAt({ ...kept, firstReportedAt: undefined })
        tx.update(keptRef, {
          firstReportedAt: Math.min(own, ...others),
          // The join copied these photos across. They show something else.
          ...(itsPhotos.length > 0 && {
            mediaRefs: photosOf(kept).filter((photo) => !itsPhotos.includes(photo)),
          }),
        })
      }
      writeReportEvent(tx, db, { eventType: 'separated', reportId, actor: actor.uid, at })
      writeReportEvent(tx, db, {
        eventType: 'separated_from',
        reportId: keptRef.id,
        actor: actor.uid,
        at,
      })
      return { reportId, status: 'new' as const }
    }),
  )
}

export const separateReport = adminCallable({
  name: 'separateReport',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: separateReportCore,
})
