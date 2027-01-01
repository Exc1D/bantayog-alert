import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  placeFromOps,
  reportDocSchema,
} from '@bantayog/shared-validators'
import {
  describeIncident,
  describeInFilipino,
  dispatchIncident,
} from '../dispatches/dispatch-incident.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { readCopies, writeCopies, writeKnown } from './incident-copies.js'
import type { Known } from './joined-reports.js'
import { writeReportEvent } from './report-event.js'
import { OVER } from './set-incident-place.js'
import { reportInTown } from './town-report.js'

const schema = z
  .object({
    reportId: z.string().min(1).max(128),
    reportType: reportDocSchema.shape.reportType,
    severity: reportDocSchema.shape.severity,
    idempotencyKey: z.uuid(),
  })
  .strict()

const words = (value: unknown) => String(value).replaceAll('_', ' ')

/**
 * The caller said flood and it is a landslide. Changes what it is, and how bad,
 * in every copy, and tells whoever is already going: they may need other tools.
 */
export async function correctIncidentCore(
  db: Firestore,
  deps: AdminDeps<z.infer<typeof schema>>,
): Promise<{ reportId: string }> {
  const { reportId, reportType, severity, actor } = deps
  return onceForAdmin(db, 'correctIncident', deps, async () => {
    const done = await db.runTransaction(async (tx) => {
      const [reportSnap, opsSnap, copies] = await Promise.all([
        tx.get(db.collection('reports').doc(reportId)),
        tx.get(db.collection('report_ops').doc(reportId)),
        readCopies(tx, db, reportId),
      ])
      const report = reportInTown(reportSnap, actor.claims)
      if (OVER.includes(String(report.status))) {
        throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'Report is already closed')
      }
      const before: Known = { report, ops: opsSnap.data() ?? {} }
      const fixed = { reportType, severity }
      const after: Known = {
        report: { ...report, ...fixed },
        ops: { ...before.ops, ...fixed },
      }
      const at = deps.now.toMillis()
      const { teams } = writeCopies(tx, copies, { before, after, at })
      writeKnown(tx, db, reportId, after, { at, more: { reportType }, moreOps: { reportType } })
      writeReportEvent(tx, db, {
        eventType: 'facts_corrected',
        ...{ reportId, actor: actor.uid, at },
        reason: `It was: ${words(report.reportType)}, ${words(report.severity)} danger`,
      })
      return { teams, incident: dispatchIncident(after.report, placeFromOps(after.ops)) }
    })
    await Promise.all(
      done.teams.map(({ dispatchId, uid }) =>
        sendFcmToResponder({
          uid,
          title: 'The office corrected what it is',
          body: `${describeIncident(done.incident)}. Open the app to see what is known.`,
          fil: {
            title: 'Itinama ng opisina kung ano ito',
            body: `${describeInFilipino(done.incident)}. Buksan ang app para makita ang nalalaman.`,
          },
          data: { kind: 'news', dispatchId, reportId },
        }),
      ),
    )
    return { reportId }
  })
}

export const correctIncident = adminCallable({
  name: 'correctIncident',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: correctIncidentCore,
})
