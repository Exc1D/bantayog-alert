import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https'
import {
  FieldValue,
  Timestamp,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, kmBetween, logDimension, type TeamNews } from '@bantayog/shared-validators'
import type { UserRole } from '@bantayog/shared-types'
import { adminDb } from '../../admin-init.js'
import { requireActiveAccount } from '../shared/active-account.js'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import {
  withIdempotency,
  IdempotencyInProgressError,
  IdempotencyMismatchError,
} from '../../idempotency/guard.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import {
  buildMergeDuplicateReportUpdate,
  buildMergeEventData,
  buildPrimaryMergeReportUpdate,
  excludesPrimaryReportId,
  hasUniqueDuplicateReportIds,
  type MergeOpsRow,
  type MergeReportRow,
  validateMergeActorClaims,
  validateMergeOpsRows,
} from './merge-duplicates-policy.js'
import {
  isAboutPlace,
  pushNews,
  readCopies,
  writeCopies,
  writeKnown,
  type TeamsToTell,
} from './incident-copies.js'
import {
  alone,
  hasSurePin,
  joinAll,
  photosOf,
  placeOf,
  withJoined,
  type Known,
} from './joined-reports.js'
import { askedTogether } from './asked-all.js'
import { askedOfProvince } from './province-help.js'
import { writeReportEvent } from './report-event.js'
import { reportedAt } from './report-time.js'
import { waitingTogether } from './waiting.js'

const STATUSES_WITH_A_TEAM = new Set(['assigned', 'acknowledged', 'en_route', 'on_scene'])

interface JoinedBefore {
  id: string
  mergedInto: unknown
  photos: string[]
}

/** Reports that were joined into one of these before. They move along with it. */
async function readJoinedBefore(tx: Transaction, db: Firestore, ids: string[]) {
  const found: JoinedBefore[] = []
  // Firestore takes 30 values in one "in".
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await tx.get(
      db.collection('reports').where('mergedInto', 'in', ids.slice(i, i + 30)),
    )
    for (const doc of snap.docs) {
      const data = doc.data()
      found.push({ id: doc.id, mergedInto: data.mergedInto, photos: photosOf(data) })
    }
  }
  return found
}

const log = logDimension('mergeDuplicates')

export const inputSchema = z
  .object({
    primaryReportId: z.string().min(1),
    duplicateReportIds: z.array(z.string().min(1)).min(1).max(50),
    /** The report whose pin is right for everyone. Left out when nobody knows. */
    placeFrom: z.string().min(1).optional(),
    idempotencyKey: z.uuid(),
  })
  .refine((data) => hasUniqueDuplicateReportIds(data.duplicateReportIds), {
    message: 'duplicateReportIds must be unique',
    path: ['duplicateReportIds'],
  })
  .refine((data) => excludesPrimaryReportId(data.primaryReportId, data.duplicateReportIds), {
    message: 'primaryReportId cannot be in duplicateReportIds',
    path: ['duplicateReportIds'],
  })
  .refine(
    ({ placeFrom, primaryReportId, duplicateReportIds }) =>
      placeFrom === undefined || [primaryReportId, ...duplicateReportIds].includes(placeFrom),
    { message: 'placeFrom must be one of the reports', path: ['placeFrom'] },
  )

export interface MergeDuplicatesActor {
  uid: string
  claims: { role: UserRole; municipalityId?: string; active: boolean; auth_time: number }
}

export type MergeDuplicatesResult =
  | { success: true; mergedCount: number }
  | { success: false; errorCode: string }

/** The error code, when these reports may not be joined. */
function whyNot(
  primaryReportId: string,
  opsSnaps: DocumentSnapshot[],
  reportSnaps: DocumentSnapshot[],
  actor: MergeDuplicatesActor,
): string | undefined {
  if (opsSnaps.some((snap) => !snap.exists)) return 'not-found'
  const opsRows = opsSnaps.map(
    (snap): MergeOpsRow => ({ id: snap.id, municipalityId: snap.data()?.municipalityId }),
  )
  const opsPolicy = validateMergeOpsRows(opsRows, actor.claims)
  if (!opsPolicy.success) return opsPolicy.errorCode
  if (reportSnaps.some((snap) => !snap.exists)) return 'not-found'
  // Merging would strand a team that was already sent to the duplicate.
  const hasTeam = reportSnaps.some(
    (snap) => snap.id !== primaryReportId && STATUSES_WITH_A_TEAM.has(String(snap.data()?.status)),
  )
  return hasTeam ? 'failed-precondition' : undefined
}

/** What the history says about the place, and the event that can take it back. */
function writePlaceEvents(
  tx: Transaction,
  db: Firestore,
  change: {
    reportId: string
    actor: string
    at: number
    before: Known
    after: Known
    news: TeamNews[]
    placeFrom: string | undefined
  },
): { placeEventId?: string } {
  const { before, after, news, placeFrom, ...about } = change
  const isKept = placeFrom === about.reportId
  if (isKept) writeReportEvent(tx, db, { eventType: 'place_kept', ...about })
  if (!isAboutPlace(news)) return {}
  const [from, to] = [placeOf(before), placeOf(after)]
  const placeEventId = writeReportEvent(tx, db, {
    eventType: placeFrom === undefined || isKept ? 'place_joined' : 'place_chosen',
    ...{ ...about, before: from, news },
    ...(to.landmark !== from.landmark && { reason: to.landmark }),
    ...(news.includes('place') &&
      from.location &&
      to.location && { movedKm: kmBetween(from.location, to.location) }),
  })
  return { placeEventId }
}

function writeDuplicate(
  tx: Transaction,
  db: Firestore,
  join: {
    primaryReportId: string
    dupId: string
    one: Known | undefined
    its: JoinedBefore[]
    at: number
  },
): void {
  const { primaryReportId, dupId, one = { report: {}, ops: {} }, its, at } = join
  const update = { ...buildMergeDuplicateReportUpdate(primaryReportId) }
  const updatedAt = Timestamp.now()
  if (its.length === 0) {
    tx.update(db.collection('reports').doc(dupId), {
      ...{ ...update, citizen: FieldValue.delete(), updatedAt },
    })
    tx.update(db.collection('report_ops').doc(dupId), { status: update.status, updatedAt })
    return
  }
  // It goes back to what it said itself. The others now belong to the one that stays.
  writeKnown(tx, db, dupId, alone(one), {
    at,
    more: {
      ...update,
      citizen: FieldValue.delete(),
      firstReportedAt: FieldValue.delete(),
      mediaRefs: photosOf(one.report).filter(
        (photo) => !its.some(({ photos }) => photos.includes(photo)),
      ),
      updatedAt,
    },
    moreOps: { status: update.status, updatedAt },
  })
}

export async function mergeDuplicatesCore(
  db: FirebaseFirestore.Firestore,
  input: z.infer<typeof inputSchema>,
  actor: MergeDuplicatesActor,
  correlationId = crypto.randomUUID(),
): Promise<MergeDuplicatesResult> {
  const actorPolicy = validateMergeActorClaims(actor.claims)
  if (!actorPolicy.success) {
    switch (actorPolicy.reason) {
      case 'role':
        log({
          severity: 'ERROR',
          code: 'merge.permission_denied',
          message: 'Caller role not allowed',
          data: { role: actor.claims.role, correlationId },
        })
        return { success: false, errorCode: 'permission-denied' }
      case 'inactive':
        log({
          severity: 'ERROR',
          code: 'merge.permission_denied',
          message: 'Caller account is not active',
          data: { correlationId },
        })
        return { success: false, errorCode: 'permission-denied' }
      default:
        log({
          severity: 'ERROR',
          code: 'merge.permission_denied',
          message: 'Unknown actor policy failure',
          data: { correlationId, actorPolicyReason: actorPolicy.reason },
        })
        return { success: false, errorCode: 'permission-denied' }
    }
  }

  const { primaryReportId, duplicateReportIds, placeFrom, idempotencyKey } = input
  const allIds = [primaryReportId, ...duplicateReportIds]

  const { result: cached } = await withIdempotency(
    db,
    { key: `mergeDuplicates:${actor.uid}:${idempotencyKey}`, payload: input },
    async (): Promise<MergeDuplicatesResult> => {
      let tell: TeamsToTell | undefined
      const result = await db.runTransaction(async (tx): Promise<MergeDuplicatesResult> => {
        // Read report_ops inside transaction
        const opsSnaps = await Promise.all(
          allIds.map((id) => tx.get(db.collection('report_ops').doc(id))),
        )

        const reportSnaps = await Promise.all(
          allIds.map((id) => tx.get(db.collection('reports').doc(id))),
        )
        const refusal = whyNot(primaryReportId, opsSnaps, reportSnaps, actor)
        if (refusal) return { success: false, errorCode: refusal }

        const reportRows: MergeReportRow[] = reportSnaps.map((snap) => ({
          id: snap.id,
          mediaRefs: snap.data()?.mediaRefs,
          reportedAt: reportedAt(snap.data()),
        }))

        const [copies, joinedBefore] = await Promise.all([
          readCopies(tx, db, primaryReportId),
          readJoinedBefore(tx, db, duplicateReportIds),
        ])
        const at = Date.now()
        const known = allIds.map(
          (_, i): Known => ({
            report: reportSnaps[i]?.data() ?? {},
            ops: opsSnaps[i]?.data() ?? {},
          }),
        )
        const [before = { report: {}, ops: {} }, ...going] = known
        const source = known[allIds.indexOf(placeFrom ?? '')]
        // The pin that was chosen was moved or doubted by someone else meanwhile.
        if (placeFrom !== undefined && (!source || !hasSurePin(source))) {
          return { success: false, errorCode: 'failed-precondition' }
        }
        // Joining must never hide who is in danger, or where they are.
        const { joined, from: pinFrom } = joinAll(
          { id: primaryReportId, ...before },
          going.map((one, i) => ({ id: duplicateReportIds[i] ?? '', ...one })),
          placeFrom,
        )
        const after = withJoined(before, joined, pinFrom)
        tell = writeCopies(tx, copies, { before, after, at })
        const { news } = tell
        const placeEventId = writePlaceEvents(tx, db, {
          ...{ reportId: primaryReportId, actor: actor.uid, at },
          ...{ before, after, news, placeFrom },
        })
        writeKnown(tx, db, primaryReportId, after, {
          at,
          more: {
            ...buildPrimaryMergeReportUpdate(primaryReportId, reportRows),
            ...waitingTogether(known.map(({ report }) => report)),
            ...askedOfProvince(known.map(({ report }) => report)),
            ...askedTogether(known.map(({ report }, i) => ({ id: allIds[i] ?? '', data: report }))),
            updatedAt: Timestamp.now(),
          },
          moreOps: { ...placeEventId, updatedAt: Timestamp.now() },
        })

        const eventRef = db.collection('report_events').doc()
        tx.set(eventRef, {
          ...buildMergeEventData({
            eventId: eventRef.id,
            primaryReportId,
            actorUid: actor.uid,
            actorRole: actor.claims.role,
            at: Timestamp.now(),
            correlationId,
            duplicateReportIds,
          }),
          // What they said is in this one now, and must be found again to erase it.
          alsoAbout: [...duplicateReportIds, ...joinedBefore.map(({ id }) => id)],
          ...(news.length > 0 && { news }),
        })

        duplicateReportIds.forEach((dupId, i) => {
          const its = joinedBefore.filter(({ mergedInto }) => mergedInto === dupId)
          writeDuplicate(tx, db, { primaryReportId, dupId, one: going[i], its, at })
        })
        for (const { id } of joinedBefore) {
          tx.update(db.collection('reports').doc(id), { mergedInto: primaryReportId })
        }

        log({
          severity: 'INFO',
          code: 'merge.complete',
          message: `Merged ${String(duplicateReportIds.length)} duplicates into ${primaryReportId}`,
          data: { correlationId },
        })

        return { success: true, mergedCount: duplicateReportIds.length }
      })
      if (tell) await pushNews(tell)
      return result
    },
  ).catch((err: unknown): { result: MergeDuplicatesResult; fromCache: boolean } => {
    if (err instanceof IdempotencyInProgressError) {
      return { result: { success: false, errorCode: 'resource-exhausted' }, fromCache: false }
    }
    if (err instanceof IdempotencyMismatchError) {
      return { result: { success: false, errorCode: 'already-exists' }, fromCache: false }
    }
    throw err
  })

  return cached
}

export const mergeDuplicates = onCall(
  { region: 'asia-southeast1', enforceAppCheck: shouldEnforceAppCheck(), maxInstances: 100 },
  async (req: CallableRequest<unknown>) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'sign-in required')
    const claims = req.auth.token as Record<string, unknown> | null
    if (!claims) throw new HttpsError('unauthenticated', 'token required')
    if (claims.role !== 'municipal_admin' && claims.role !== 'provincial_superadmin') {
      throw new HttpsError('permission-denied', 'municipal_admin or provincial_superadmin required')
    }
    const accountStatus = claims.accountStatus as string | undefined
    if (claims.active !== true && accountStatus !== 'active') {
      throw new HttpsError('permission-denied', 'account is not active')
    }
    if (claims.role === 'municipal_admin' && claims.municipalityId === undefined) {
      throw new HttpsError('permission-denied', 'municipalityId missing from token claims')
    }

    await requireActiveAccount(adminDb, req.auth.uid)
    const parsed = inputSchema.safeParse(req.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')

    await enforceRateLimit(adminDb, {
      key: `mergeDuplicates:${req.auth.uid}`,
      limit: 60,
      windowSeconds: 60,
      now: Timestamp.now(),
    })

    try {
      const correlationId = crypto.randomUUID()
      const actorClaims: MergeDuplicatesActor['claims'] = {
        role: claims.role,
        active: claims.active as boolean,
        auth_time: claims.auth_time as number,
      }
      if (typeof claims.municipalityId === 'string') {
        actorClaims.municipalityId = claims.municipalityId
      }
      return await mergeDuplicatesCore(
        adminDb,
        parsed.data,
        {
          uid: req.auth.uid,
          claims: actorClaims,
        },
        correlationId,
      )
    } catch (err: unknown) {
      if (err instanceof BantayogError) {
        throw bantayogErrorToHttps(err)
      }
      throw err
    }
  },
)
