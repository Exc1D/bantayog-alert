import { FieldValue, type DocumentData, type Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { isAboutPlace, pushNews, readCopies, writeCopies, writeKnown } from './incident-copies.js'
import { joinedOf, photosOf, placeOf, withJoined, type Known } from './joined-reports.js'
import { askedApart } from './asked-all.js'
import { writeReportEvent } from './report-event.js'
import { reportedAt } from './report-time.js'
import { reportInTown } from './town-report.js'
import { waitingApart } from './waiting.js'

const schema = z
  .object({
    reportId: z.string().min(1).max(128),
    idempotencyKey: z.uuid(),
  })
  .strict()

/** The join copied its photos across. They show something else. */
function photosWithout(report: DocumentData, kept: DocumentData, others: DocumentData[]) {
  const itsPhotos = photosOf(report).filter(
    (photo) => !others.some((other) => photosOf(other).includes(photo)),
  )
  if (itsPhotos.length === 0) return {}
  return { mediaRefs: photosOf(kept).filter((photo) => !itsPhotos.includes(photo)) }
}

/**
 * Undoes one join. The report goes back to "Needs checking" as its own
 * incident, because whoever joined it was wrong about it once already.
 */
export function separateReportCore(db: Firestore, deps: AdminDeps<z.infer<typeof schema>>) {
  const { reportId, actor } = deps
  return onceForAdmin(db, 'separateReport', deps, async () => {
    const tell = await db.runTransaction(async (tx) => {
      const ref = db.collection('reports').doc(reportId)
      const opsRef = db.collection('report_ops').doc(reportId)
      const [snap, opsSnap] = await Promise.all([tx.get(ref), tx.get(opsRef)])
      const report = reportInTown(snap, actor.claims)
      if (report.status !== 'merged_as_duplicate' || typeof report.mergedInto !== 'string') {
        throw new BantayogError(
          BantayogErrorCode.FAILED_PRECONDITION,
          'This report is not joined to another',
        )
      }
      const keptId = report.mergedInto
      const [keptSnap, keptOps, joined, copies] = await Promise.all([
        tx.get(db.collection('reports').doc(keptId)),
        tx.get(db.collection('report_ops').doc(keptId)),
        tx.get(db.collection('reports').where('mergedInto', '==', keptId)),
        readCopies(tx, db, keptId),
      ])
      const at = deps.now.toMillis()
      const waiting = waitingApart(reportId, keptSnap.data())
      const asked = askedApart(reportId, keptSnap.data())

      tx.update(ref, {
        status: 'new',
        ...waiting.its,
        ...asked.its,
        mergedInto: FieldValue.delete(),
        lastStatusAt: at,
        lastStatusBy: actor.uid,
      })
      if (opsSnap.exists) tx.update(opsRef, { status: 'new', updatedAt: at })
      writeReportEvent(tx, db, { eventType: 'separated', reportId, actor: actor.uid, at })

      const kept = keptSnap.data()
      if (!kept) return null
      // Everything this report added to the other one goes with it.
      const before: Known = { report: kept, ops: keptOps.data() ?? {} }
      const { [reportId]: _, ...stay } = joinedOf(before.ops)
      const after = withJoined(before, stay)
      const teams = writeCopies(tx, copies, { before, after, at })
      const { news } = teams
      const isPlaceBack = isAboutPlace(news)
      const eventId = writeReportEvent(tx, db, {
        eventType: 'separated_from',
        ...{ reportId: keptId, actor: actor.uid, at },
        ...(news.length > 0 && { news }),
        ...(isPlaceBack && { before: placeOf(before) }),
      })
      const others = joined.docs.filter((d) => d.id !== reportId).map((d) => d.data())
      const own = reportedAt({ ...kept, firstReportedAt: undefined })
      writeKnown(tx, db, keptId, after, {
        at,
        more: {
          firstReportedAt: Math.min(own, ...others.map(reportedAt)),
          ...photosWithout(report, kept, others),
          ...waiting.stays,
          ...asked.stays,
        },
        moreOps: isPlaceBack ? { placeEventId: eventId } : {},
      })
      return teams
    })
    if (tell) await pushNews(tell)
    return { reportId, status: 'new' as const }
  })
}

export const separateReport = adminCallable({
  name: 'separateReport',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: separateReportCore,
})
