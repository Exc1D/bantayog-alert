import { HttpsError, onCall } from 'firebase-functions/v2/https'
import {
  FieldValue,
  Timestamp,
  type DocumentData,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode, warningDetails } from '@bantayog/shared-validators'
import { adminDb } from '../../admin-init.js'
import { PROVINCIAL_SUPERADMIN } from '../../constants/roles.js'
import { toAdminClaims } from '../dispatches/dispatch-scope.js'
import { requireActiveAccount } from '../shared/active-account.js'
import { onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getAdminCallableCorsOrigins } from '../shared/callable-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { bantayogErrorToHttps, requireAuth, requireMfaAuth } from '../shared/https-error.js'
import { ring, type Rung } from './ring.js'
import { isOnlyFor, townsOf, warningBody, warningTitle } from './callables.js'

const schema = z
  .object({
    alertId: z.string().min(1).max(128),
    message: z.string().trim().min(1).max(500),
    /** Names. Empty: the whole town. */
    barangays: z.array(z.string().min(1).max(100)).max(100),
    /** Null: it began when it was sent. */
    startsAt: z.number().int().nullable(),
    /** Null: nobody knows yet when it ends. */
    endsAt: z.number().int().nullable(),
    /** Ring the phones and show it as new. Not for a spelling mistake. */
    tellAgain: z.boolean(),
    /** The version the admin was looking at. */
    seenAt: z.number(),
    idempotencyKey: z.uuid(),
  })
  .strict()
type Deps = AdminDeps<z.infer<typeof schema>>

const precondition = (message: string) =>
  new BantayogError(BantayogErrorCode.FAILED_PRECONDITION, message)

const versionOf = (data: DocumentData): unknown =>
  data.updatedAt ?? data.publishedAt ?? data.declaredAt

/** Two people may have it open, and people in danger act on the result. */
function refuseWarning(data: DocumentData, { actor, seenAt }: Deps): void {
  const { role, municipalityId } = actor.claims
  if (role === 'municipal_admin' && !isOnlyFor(data, municipalityId)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Only the province can change this one')
  }
  if (typeof data.endedAt === 'number') throw precondition('It was already ended')
  if (data.visibility !== 'public') throw precondition('It is hidden. Show it first')
  if (versionOf(data) !== seenAt) {
    throw new BantayogError(
      BantayogErrorCode.CONFLICT,
      'It was changed in the meantime. Look at it first',
    )
  }
}

const sameNames = (a: string[], b: string[]) => [...a].sort().join('|') === [...b].sort().join('|')

/** Another place or another time. Somebody new is in danger, or nobody is any more. */
function isForOthers(data: DocumentData, { barangays, startsAt, endsAt }: Deps): boolean {
  const before = warningDetails(data)
  return (
    !sameNames(before.barangays, barangays) ||
    (before.startsAt ?? null) !== startsAt ||
    (before.endsAt ?? null) !== endsAt
  )
}

function refuseChange(data: DocumentData, deps: Deps): void {
  const { startsAt, endsAt, barangays, tellAgain, now } = deps
  if (endsAt !== null && endsAt <= Math.max(now.toMillis(), startsAt ?? 0)) {
    throw precondition('It must end later than now, and after it starts')
  }
  if (!tellAgain && isForOthers(data, deps)) {
    throw precondition('The place or the time changes, so people must be told')
  }
  // Barangay names repeat between towns.
  if (barangays.length > 0 && townsOf(data).length !== 1) {
    throw precondition('It is for several towns')
  }
}

/** Who changed what, with the words from before. */
function writeDown(tx: Transaction, db: Firestore, data: DocumentData, deps: Deps): void {
  const { alertId, message, barangays, startsAt, endsAt, tellAgain, actor, now } = deps
  const was = warningDetails(data)
  const ref = db.collection('audit_events').doc()
  const towns = townsOf(data)
  tx.set(ref, {
    ...{ eventId: ref.id, eventType: 'warning_changed', alertId, tellAgain },
    ...(towns.length === 1 && { municipalityId: towns[0] }),
    before: {
      message: String(data.message),
      barangays: was.barangays,
      startsAt: was.startsAt ?? null,
      endsAt: was.endsAt ?? null,
    },
    after: { message, barangays, startsAt, endsAt },
    ...{ actor: actor.uid, actorRole: actor.claims.role ?? 'unknown' },
    ...{ at: now.toMillis(), schemaVersion: 1 },
  })
}

// DRAFT: the Filipino word has not yet been reviewed by a native speaker.
const CHANGED = { en: 'Changed.', fil: 'May binago.' }

/**
 * The river rises, or the order lasts longer. Ending the warning and sending a
 * new one would first tell every phone that it is over, while it is not.
 */
export async function changeAlertCore(
  db: Firestore,
  deps: Deps,
): Promise<{ alertId: string } & Partial<Rung>> {
  const { alertId, message, barangays, startsAt, endsAt, tellAgain, now } = deps
  const at = now.toMillis()
  const ref = db.collection('alerts').doc(alertId)
  return onceForAdmin(db, 'changeAlert', deps, async () => {
    const before = await db.runTransaction(async (tx) => {
      const data = (await tx.get(ref)).data()
      if (!data) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'It is not there any more')
      refuseWarning(data, deps)
      refuseChange(data, deps)
      tx.update(ref, {
        message,
        // Old warnings have their words here, and the citizen app reads it first.
        body: FieldValue.delete(),
        affectedBarangayIds: barangays.length > 0 ? barangays : FieldValue.delete(),
        effectiveFrom: startsAt ?? FieldValue.delete(),
        effectiveUntil: endsAt ?? FieldValue.delete(),
        // It is the version too, so it always moves on.
        updatedAt: Math.max(at, Number(versionOf(data) ?? 0) + 1),
        // Every app puts the newest first. `declaredAt` still says when it began.
        ...(tellAgain && { publishedAt: at, changedAt: at }),
      })
      writeDown(tx, db, data, deps)
      return data
    })
    if (!tellAgain) return { alertId }
    const hazardType = String(before.hazardType)
    const data = {
      ...{ roadName: before.roadName as unknown, affectedBarangayIds: barangays },
      affectedSectors: before.affectedSectors as unknown,
      ...{ effectiveFrom: startsAt, effectiveUntil: endsAt },
    }
    const townIds = townsOf(before)
    const rung = await ring(db, {
      townIds,
      words: (language) => ({
        title: `${CHANGED[language]} ${warningTitle(hazardType, townIds, data, language)}`,
        body: warningBody(data, message, language),
      }),
      data: { alertId, hazardType },
      until: endsAt,
    })
    return { alertId, ...rung }
  })
}

export const changeAlert = onCall(
  {
    region: 'asia-southeast1',
    cors: getAdminCallableCorsOrigins(),
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
  },
  async (request) => {
    const { uid, claims } = requireAuth(request, [PROVINCIAL_SUPERADMIN, 'municipal_admin'])
    requireMfaAuth(request)
    const parsed = schema.safeParse(request.data)
    if (!parsed.success) throw new HttpsError('invalid-argument', 'malformed payload')
    await requireActiveAccount(adminDb, uid)
    const now = Timestamp.now()
    try {
      await enforceRateLimit(adminDb, {
        ...{ key: `changeAlert:${uid}`, limit: 10, windowSeconds: 300, now },
      })
      return await changeAlertCore(adminDb, {
        ...parsed.data,
        actor: { uid, claims: toAdminClaims(claims) },
        now,
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) throw bantayogErrorToHttps(err)
      throw err
    }
  },
)
