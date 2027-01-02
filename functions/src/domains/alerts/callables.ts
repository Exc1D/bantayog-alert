import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  CAMARINES_NORTE_MUNICIPALITIES,
  WARNING_KINDS,
  warningDetails,
  warningHeadline,
  warningLines,
  warningName,
} from '@bantayog/shared-validators'
import { requireAuth, requireMfaAuth } from '../shared/https-error.js'
import { requireActiveAccount } from '../shared/active-account.js'
import { PDRRMO, PROVINCIAL_SUPERADMIN } from '../../constants/roles.js'
import { streamAuditEvent } from '../ops/audit-stream.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { getAdminCallableCorsOrigins } from '../shared/callable-config.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import { Timestamp } from 'firebase-admin/firestore'

const SECTOR_TYPES = [
  'public_schools',
  'private_schools',
  'government_offices',
  'private_business',
  'healthcare',
  'transportation',
  'all',
] as const

const declareAlertInputSchema = z.object({
  hazardType: z.enum(WARNING_KINDS),
  affectedMunicipalityIds: z.array(z.string().min(1)).min(1),
  message: z.string().min(1).max(500),
  reportId: z.uuid().optional(),
  effectiveFrom: z.number().int().optional(),
  effectiveUntil: z.number().int().optional(),
  expectedResolutionAt: z.number().int().optional(),
  affectedSectors: z.array(z.enum(SECTOR_TYPES)).optional(),
  affectedBarangayIds: z.array(z.string().min(1)).optional(),
  roadName: z.string().trim().min(1).max(200).optional(),
})

/** "Flood warning: only Lag-on (Daet)". Every phone rings, so it must say at once who it is for. */
export function warningTitle(
  hazardType: string,
  townIds: string[],
  data: Record<string, unknown>,
): string {
  const towns = CAMARINES_NORTE_MUNICIPALITIES.filter(({ id }) => townIds.includes(id))
  const isEverywhere = towns.length === CAMARINES_NORTE_MUNICIPALITIES.length
  const town = isEverywhere ? 'Camarines Norte' : towns.map(({ label }) => label).join(', ')
  const details = warningDetails(data)
  const where = [...(details.road ? [details.road] : []), town || townIds.join(', ')].join(', ')
  const headline = warningHeadline(warningName(hazardType, 'en'), details, 'en')
  // "Lag-on, Daet" reads like both.
  return details.barangays.length > 0 ? `${headline} (${where})` : `${headline}: ${where}`
}

/** The title only counts many barangays. Then the names come before anything else. */
export function warningBody(data: Record<string, unknown>, message: string): string {
  // The title names the road already.
  const details = warningDetails({ ...data, roadName: undefined })
  const { where, when, who } = warningLines(details, 'en')
  return [where && `${where}.`, message, when && `${when}.`, who && `${who}.`]
    .filter(Boolean)
    .join(' ')
}

const DAY_S = 24 * 60 * 60
/**
 * How long a phone without signal still gets it. An old warning that rings after it is over
 * frightens people, and one that is given up too early warns nobody.
 */
export const keepTryingFor = (until: unknown, now: number): number =>
  typeof until === 'number' && Number.isFinite(until)
    ? Math.min(Math.max(Math.round((until - now) / 1000), 60), DAY_S)
    : DAY_S / 2

/** False: the warning is in the app, but no phone rang. The office has to know that. */
export async function ring(
  notification: { title: string; body: string },
  data: Record<string, string>,
  until?: unknown,
): Promise<boolean> {
  if (process.env.FUNCTIONS_EMULATOR === 'true') return true
  try {
    const headers = { Urgency: 'high', TTL: String(keepTryingFor(until, Date.now())) }
    await getMessaging().send({ topic: 'alerts', notification, data, webpush: { headers } })
    return true
  } catch (err: unknown) {
    console.error('FCM push failed:', err)
    return false
  }
}

export async function declareAlertCore(
  db: Firestore,
  input: unknown,
  actor: { uid: string; claims?: Record<string, unknown> },
): Promise<{ alertId: string; rang: boolean }> {
  const validated = declareAlertInputSchema.parse(input)
  const affectedMunicipalityIds = [...new Set(validated.affectedMunicipalityIds)]
  if (actor.claims?.role === 'municipal_admin') {
    const municipalityId = actor.claims.municipalityId
    if (
      typeof municipalityId !== 'string' ||
      affectedMunicipalityIds.some((id) => id !== municipalityId)
    ) {
      throw new HttpsError(
        'permission-denied',
        'municipal_admin can only declare alerts for their municipality',
      )
    }
  }
  const alertId = randomUUID()
  const now = Date.now()
  const { effectiveFrom = 0, effectiveUntil = Infinity } = validated
  // Over before it began, no phone would show it, while the office believes that people know.
  if (effectiveUntil <= Math.max(now, effectiveFrom)) {
    throw new HttpsError('failed-precondition', 'It must end later than now, and after it starts')
  }
  const municipalityId =
    affectedMunicipalityIds.length === 1 ? affectedMunicipalityIds[0] : undefined
  const municipalityScope = Object.fromEntries(affectedMunicipalityIds.map((id) => [id, true]))

  const alertDoc: Record<string, unknown> = {
    alertId,
    alertType: 'alert',
    ...validated,
    affectedMunicipalityIds,
    municipalityScope,
    ...(municipalityId ? { municipalityId } : {}),
    declaredBy: actor.uid,
    declaredAt: now,
    publishedAt: now,
    visibility: 'public',
    schemaVersion: 1,
  }

  await db.collection('alerts').doc(alertId).set(alertDoc)

  const about = warningTitle(validated.hazardType, affectedMunicipalityIds, validated)
  const rang = await ring(
    { title: about, body: warningBody(validated, validated.message) },
    { alertId, hazardType: validated.hazardType },
    validated.effectiveUntil,
  )

  void streamAuditEvent({
    eventType: 'alert_declared',
    actorUid: actor.uid,
    targetDocumentId: alertId,
    metadata: { hazardType: validated.hazardType },
    occurredAt: now,
  })

  return { alertId, rang }
}

export const declareAlert = onCall(
  {
    region: 'asia-southeast1',
    cors: getAdminCallableCorsOrigins(),
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
    memory: '512MiB',
  },
  async (request) => {
    const { uid, claims } = requireAuth(request, [PROVINCIAL_SUPERADMIN, PDRRMO, 'municipal_admin'])
    requireMfaAuth(request)
    await requireActiveAccount(getFirestore(), uid)

    await enforceRateLimit(getFirestore(), {
      key: `declareAlert:${uid}`,
      // Named barangays are in one town, so the province sends one for each of its 12 towns.
      limit: 30,
      windowSeconds: 300,
      now: Timestamp.now(),
    })

    return declareAlertCore(getFirestore(), request.data, { uid, claims })
  },
)

const endAlertInputSchema = z
  .object({
    alertId: z.string().min(1).max(128),
    /** What people need to know now, such as "You can go home". */
    message: z.string().trim().min(1).max(500).optional(),
  })
  .strict()

export const townsOf = ({ affectedMunicipalityIds: towns }: DocumentData): string[] =>
  Array.isArray(towns) ? towns.filter((id): id is string => typeof id === 'string') : []

/** Without any town it is for everybody, so it is not one town's to change. */
export function isOnlyFor(data: DocumentData, townId: unknown): boolean {
  const towns = townsOf(data)
  return towns.length > 0 && towns.every((id) => id === townId)
}

/**
 * The danger has passed. The warning stays readable and says that it ended, and
 * the phones that rang for it ring once more: nobody stays away from home because
 * only the start was told.
 */
export async function endAlertCore(
  db: Firestore,
  input: unknown,
  actor: { uid: string; claims: Record<string, unknown> },
): Promise<{ alertId: string; rang?: boolean }> {
  const { alertId, message } = endAlertInputSchema.parse(input)
  const now = Date.now()
  const warning = await db.runTransaction(async (tx) => {
    const ref = db.collection('alerts').doc(alertId)
    const data = (await tx.get(ref)).data()
    if (!data) throw new HttpsError('not-found', 'alert not found')
    // A warning for several towns belongs to the province.
    const { role, municipalityId } = actor.claims
    if (role === 'municipal_admin' && !isOnlyFor(data, municipalityId)) {
      throw new HttpsError('permission-denied', 'alert not only for your municipality')
    }
    // Sent again after a lost answer: no phone rings twice.
    if (typeof data.endedAt === 'number') return null
    tx.update(ref, {
      ...{ effectiveUntil: now, endedAt: now, endedBy: actor.uid, updatedAt: now },
      // Most people read it in the app, because their phone never rang.
      ...(message && { endMessage: message }),
    })
    return data
  })
  if (!warning) return { alertId }

  const title = warningTitle(String(warning.hazardType), townsOf(warning), warning)
  // It was hidden: nobody can still be waiting for its end.
  let rang = true
  if (warning.visibility === 'public') {
    rang = await ring(
      { title: `It is over. ${title}`, body: message ?? 'The warning has ended.' },
      { alertId, hazardType: String(warning.hazardType) },
    )
  }
  void streamAuditEvent({
    eventType: 'alert_ended',
    actorUid: actor.uid,
    targetDocumentId: alertId,
    metadata: { hazardType: warning.hazardType },
    occurredAt: now,
  })
  return { alertId, rang }
}

export const endAlert = onCall(
  {
    region: 'asia-southeast1',
    cors: getAdminCallableCorsOrigins(),
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
  },
  async (request) => {
    const { uid, claims } = requireAuth(request, [PROVINCIAL_SUPERADMIN, 'municipal_admin'])
    requireMfaAuth(request)
    await requireActiveAccount(getFirestore(), uid)
    await enforceRateLimit(getFirestore(), {
      key: `endAlert:${uid}`,
      limit: 30,
      windowSeconds: 300,
      now: Timestamp.now(),
    })
    return endAlertCore(getFirestore(), request.data, { uid, claims })
  },
)
