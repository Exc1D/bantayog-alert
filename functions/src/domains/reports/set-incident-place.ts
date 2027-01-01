import type { Firestore, Transaction } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  kmBetween,
  MAX_LANDMARK,
} from '@bantayog/shared-validators'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { pushNews, readCopies, writeCopies, writeKnown } from './incident-copies.js'
import { joinedOf, placeOf, settle, type Known, type KnownPlace } from './joined-reports.js'
import { writeReportEvent } from './report-event.js'
import { reportInTown } from './town-report.js'

const locationSchema = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .strict()

const schema = z
  .object({
    reportId: z.string().min(1).max(128),
    /** Where the people really are. Left out when only the words are known. */
    location: locationSchema.optional(),
    landmark: z.string().trim().max(MAX_LANDMARK).optional(),
    /** Instead of the two above: the change to take back, by its event. */
    putBack: z.string().min(1).max(128).optional(),
    /** With that: the last change that was on the screen. Left out when it is the same. */
    seen: z.string().min(1).max(128).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()
  .refine(({ location, landmark, putBack, seen }) =>
    putBack === undefined
      ? landmark !== undefined && seen === undefined
      : landmark === undefined && location === undefined,
  )

const beforeSchema = z.object({
  location: locationSchema.optional(),
  landmark: z.string(),
  doubt: z.boolean(),
  disputed: z.literal(true).optional(),
  barangayId: z.string().optional(),
})

/** The place as it must be. Nobody undoes a change that they have not seen. */
async function changedPlace(
  tx: Transaction,
  db: Firestore,
  { reportId, location, landmark = '', putBack, seen = putBack }: z.infer<typeof schema>,
  known: Known,
): Promise<KnownPlace> {
  const { disputed, ...now } = placeOf(known)
  if (putBack !== undefined) {
    const event = (await tx.get(db.collection('report_events').doc(putBack))).data()
    const isSeen = event?.reportId === reportId && known.ops.placeEventId === seen
    return placeBefore(now, isSeen ? event.before : undefined)
  }
  return location
    ? { ...now, landmark, location, doubt: false }
    : { ...now, landmark, ...(disputed && { disputed }) }
}

function placeBefore(now: KnownPlace, kept: unknown): KnownPlace {
  const before = beforeSchema.safeParse(kept)
  if (!before.success) {
    throw new BantayogError(
      BantayogErrorCode.CONFLICT,
      'The place was changed again after that. Look at it first',
    )
  }
  const { location: old, disputed: was, barangayId, landmark: words, doubt } = before.data
  return {
    ...{ ...now, landmark: words, doubt },
    ...(old && { location: old }),
    ...(was && { disputed: was }),
    ...(barangayId && { barangayId }),
  }
}

/** The report with its new place. */
function withPlace(
  { report, ops: { ownPlace, placeDisputed: _, placeFrom, ...ops } }: Known,
  { location, landmark, doubt, disputed, barangayId }: KnownPlace,
  isPinSet: boolean,
): Known {
  // A person has said where it is. Only words leave a joined pin what it was.
  const joining = isPinSet
    ? ops.joined !== undefined && { joined: settle(joinedOf(ops), () => true) }
    : {
        ...(placeFrom !== undefined && { placeFrom }),
        ...(ownPlace !== undefined && { ownPlace: { ...ownPlace, landmark } }),
      }
  return {
    report: {
      ...report,
      ...(location && { publicLocation: location }),
      ...(barangayId && { barangayId }),
    },
    ops: {
      ...ops,
      nearestLandmark: landmark,
      requiresLocationFollowUp: doubt,
      ...(disputed && { placeDisputed: true }),
      ...joining,
    },
  }
}

function kindOf({ putBack, location }: z.infer<typeof schema>) {
  if (putBack) return 'place_put_back'
  return location ? 'place_set' : 'landmark_set'
}

/** Nothing about these can be changed any more. */
export const OVER = [
  'closed',
  'rejected',
  'cancelled',
  'cancelled_false_report',
  'merged_as_duplicate',
]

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
      const [reportSnap, opsSnap, copies] = await Promise.all([
        tx.get(reportRef),
        tx.get(opsRef),
        readCopies(tx, db, reportId),
      ])
      const report = reportInTown(reportSnap, actor.claims)
      if (OVER.includes(String(report.status))) {
        throw new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, 'Report is already closed')
      }
      const before: Known = { report, ops: opsSnap.data() ?? {} }
      const old = placeOf(before)
      const place = await changedPlace(tx, db, deps, before)
      const { location, landmark } = place
      const at = deps.now.toMillis()
      const isPinSet = deps.location !== undefined || putBack !== undefined
      const after = withPlace(before, place, isPinSet)
      const tell = writeCopies(tx, copies, { before, after, at })
      const eventId = writeReportEvent(tx, db, {
        eventType: kindOf(deps),
        ...{ reportId, actor: actor.uid, at },
        ...(landmark && { reason: landmark }),
        ...(isPinSet && old.location && location && { movedKm: kmBetween(old.location, location) }),
        before: old,
      })
      writeKnown(tx, db, reportId, after, { at, moreOps: { placeEventId: eventId } })
      return { eventId, tell }
    })
    await pushNews(done.tell)
    return { reportId, eventId: done.eventId }
  })
}

export const setIncidentPlace = adminCallable({
  name: 'setIncidentPlace',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: setIncidentPlaceCore,
})
