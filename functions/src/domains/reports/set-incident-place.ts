import ngeohash from 'ngeohash'
import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  MAX_LANDMARK,
  placeFromOps,
} from '@bantayog/shared-validators'
import { dispatchIncident } from '../dispatches/dispatch-incident.js'
import { coversTown, readActiveTeams } from '../dispatches/dispatch-scope.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { writeReportEvent } from './report-event.js'

const schema = z
  .object({
    reportId: z.string().min(1).max(128),
    /** Where the people really are. Left out when only the words are known. */
    location: z
      .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
      .strict()
      .optional(),
    landmark: z.string().trim().max(MAX_LANDMARK),
    idempotencyKey: z.uuid(),
  })
  .strict()

const OVER = ['closed', 'rejected', 'cancelled', 'cancelled_false_report', 'merged_as_duplicate']

/**
 * The office has found out where the people are. Moves the pin everywhere it was
 * copied, because teams and agencies cannot read the report's own record, and
 * tells whoever is already going: their map may be open at the old place.
 */
export async function setIncidentPlaceCore(db: Firestore, deps: AdminDeps<z.infer<typeof schema>>) {
  const { reportId, actor, location, landmark } = deps
  return onceForAdmin(db, 'setIncidentPlace', deps, async () => {
    const teams = await db.runTransaction(async (tx) => {
      const reportRef = db.collection('reports').doc(reportId)
      const opsRef = db.collection('report_ops').doc(reportId)
      const copies = (collection: string) =>
        tx.get(db.collection(collection).where('reportId', '==', reportId))
      const [reportSnap, opsSnap, dispatches, requests, active] = await Promise.all([
        tx.get(reportRef),
        tx.get(opsRef),
        copies('dispatches'),
        copies('agency_assistance_requests'),
        readActiveTeams(tx, db, reportId),
      ])
      const report = reportSnap.data()
      if (!report) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Report not found')
      if (!coversTown(actor.claims, report.municipalityId)) {
        throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Report not in your municipality')
      }
      if (OVER.includes(String(report.status))) {
        throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'Report is already closed')
      }
      const at = deps.now.toMillis()
      const found = location && {
        requiresLocationFollowUp: false,
        locationGeohash: ngeohash.encode(location.lat, location.lng, 6),
      }
      const place = placeFromOps({ ...opsSnap.data(), ...found, nearestLandmark: landmark })
      const incident = dispatchIncident(
        { ...report, ...(location && { publicLocation: location }) },
        place,
      )

      // The admin app reads report_ops once per incident. This tells it to look again.
      tx.update(reportRef, { placeSetAt: at, ...(location && { publicLocation: location }) })
      tx.set(opsRef, { ...found, nearestLandmark: landmark, updatedAt: at }, { merge: true })
      for (const dispatch of dispatches.docs) tx.update(dispatch.ref, { incident })
      for (const request of requests.docs) {
        const { landmark: _, ...copy } = (request.data().incident ?? {}) as Record<string, unknown>
        tx.update(request.ref, {
          incident: { ...copy, ...place, ...(location && { location }) },
        })
      }
      writeReportEvent(tx, db, {
        eventType: location ? 'place_set' : 'landmark_set',
        ...{ reportId, actor: actor.uid, at },
        ...(landmark && { reason: landmark }),
      })
      return active
    })

    await Promise.all(
      teams.map(({ dispatchId, assignedTo }) =>
        sendFcmToResponder({
          uid: assignedTo.uid,
          title: location ? 'The place has changed' : 'More about the place',
          body: [landmark && `Near: ${landmark}`, 'Open the app to see where to go.']
            .filter(Boolean)
            .join('. '),
          data: { dispatchId, reportId },
        }),
      ),
    )
    return { reportId, told: teams.length }
  })
}

export const setIncidentPlace = adminCallable({
  name: 'setIncidentPlace',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: setIncidentPlaceCore,
})
