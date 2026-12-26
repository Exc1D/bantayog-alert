import ngeohash from 'ngeohash'
import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  kmBetween,
  MAX_LANDMARK,
  placeFromOps,
} from '@bantayog/shared-validators'
import { dispatchIncident } from '../dispatches/dispatch-incident.js'
import { coversTown, readActiveTeams } from '../dispatches/dispatch-scope.js'
import { sendFcmToResponder } from '../ops/fcm-send.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { writeReportEvent } from './report-event.js'

const locationSchema = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .strict()

const schema = z
  .object({
    reportId: z.string().min(1).max(128),
    /** Where the people really are. Left out when only the words are known. */
    location: locationSchema.optional(),
    landmark: z.string().trim().max(MAX_LANDMARK).optional(),
    /** Instead of the two above: the last change to take back, by its event. */
    putBack: z.string().min(1).max(128).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()
  .refine(({ location, landmark, putBack }) =>
    putBack === undefined
      ? landmark !== undefined
      : landmark === undefined && location === undefined,
  )

const beforeSchema = z.object({
  location: locationSchema.optional(),
  landmark: z.string(),
  doubt: z.boolean(),
})

interface Change {
  landmark: string
  location?: z.infer<typeof locationSchema>
  /** Whether the pin still has to be confirmed. Left out to keep it as it is. */
  doubt?: boolean
}

/** What to change it to. Only the very last change can be taken back. */
async function changeFor(
  tx: Transaction,
  db: Firestore,
  { reportId, location, landmark = '', putBack }: z.infer<typeof schema>,
  lastPlaceEvent: unknown,
): Promise<Change> {
  if (putBack === undefined) return { landmark, ...(location && { location, doubt: false }) }
  const event = (await tx.get(db.collection('report_events').doc(putBack))).data()
  const before = beforeSchema.safeParse(event?.before)
  if (event?.reportId !== reportId || !before.success || lastPlaceEvent !== putBack) {
    throw new BantayogError(
      BantayogErrorCode.CONFLICT,
      'The place was changed again after that. Look at it first',
    )
  }
  const { location: old, ...rest } = before.data
  return { ...rest, ...(old && { location: old }) }
}

const OVER = ['closed', 'rejected', 'cancelled', 'cancelled_false_report', 'merged_as_duplicate']

/**
 * The office has found out where the people are. Moves the pin everywhere it was
 * copied, because teams and agencies cannot read the report's own record, and
 * tells whoever is already going: their map may be open at the old place.
 */
export async function setIncidentPlaceCore(db: Firestore, deps: AdminDeps<z.infer<typeof schema>>) {
  const { reportId, actor, putBack } = deps
  return onceForAdmin(db, 'setIncidentPlace', deps, async () => {
    const done = await db.runTransaction(async (tx) => {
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
      const ops = opsSnap.data()
      const change = await changeFor(tx, db, deps, ops?.placeEventId)
      const { location, landmark, doubt } = change
      const at = deps.now.toMillis()
      const found = {
        nearestLandmark: landmark,
        ...(doubt !== undefined && { requiresLocationFollowUp: doubt }),
        ...(location && { locationGeohash: ngeohash.encode(location.lat, location.lng, 6) }),
      }
      const place = placeFromOps({ ...ops, ...found })
      const old = locationSchema.safeParse(report.publicLocation).data
      const incident = dispatchIncident(
        { ...report, ...(location && { publicLocation: location }) },
        place,
      )

      // The admin app reads report_ops once per incident. This tells it to look again.
      tx.update(reportRef, { placeSetAt: at, ...(location && { publicLocation: location }) })
      for (const dispatch of dispatches.docs) tx.update(dispatch.ref, { incident })
      for (const request of requests.docs) {
        const { landmark: _, ...copy } = (request.data().incident ?? {}) as Record<string, unknown>
        tx.update(request.ref, {
          incident: { ...copy, ...place, ...(location && { location }) },
        })
      }
      const eventId = writeReportEvent(tx, db, {
        eventType: putBack ? 'place_put_back' : location ? 'place_set' : 'landmark_set',
        ...{ reportId, actor: actor.uid, at },
        ...(landmark && { reason: landmark }),
        ...(location && old && { movedKm: kmBetween(old, location) }),
        before: {
          ...(old && { location: old }),
          landmark: placeFromOps(ops).landmark ?? '',
          doubt: ops?.requiresLocationFollowUp === true,
        },
      })
      tx.set(opsRef, { ...found, placeEventId: eventId, updatedAt: at }, { merge: true })
      return { active, eventId, change }
    })

    const { active, eventId, change } = done
    await Promise.all(
      active.map(({ dispatchId, assignedTo }) =>
        sendFcmToResponder({
          uid: assignedTo.uid,
          title: change.location ? 'The place has changed' : 'More about the place',
          body: [change.landmark && `Near: ${change.landmark}`, 'Open the app to see where to go.']
            .filter(Boolean)
            .join('. '),
          data: { dispatchId, reportId },
        }),
      ),
    )
    return { reportId, eventId }
  })
}

export const setIncidentPlace = adminCallable({
  name: 'setIncidentPlace',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: setIncidentPlaceCore,
})
