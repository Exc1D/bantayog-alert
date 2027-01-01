import type { Firestore } from 'firebase-admin/firestore'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  CAMARINES_NORTE_MUNICIPALITIES,
  MAX_LANDMARK,
  MAX_PEOPLE_NEEDING_HELP,
  reportDocSchema,
  type InboxPayload,
} from '@bantayog/shared-validators'
import { coversTown } from '../dispatches/dispatch-scope.js'
import { adminCallable, onceForAdmin, type AdminDeps } from '../shared/admin-callable.js'
import { materializeCitizenReportCore } from './process-inbox-item.js'
import { generatePublicRef } from './submit-responder-witnessed-report.js'

const schema = z
  .object({
    municipalityId: z.string().min(1).max(64),
    reportType: reportDocSchema.shape.reportType,
    severity: reportDocSchema.shape.severity,
    description: z.string().trim().min(1).max(5000),
    /** Only when the office knows the place. Without it, the pin is the middle of the town. */
    location: z
      .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
      .strict()
      .optional(),
    landmark: z.string().trim().max(MAX_LANDMARK).optional(),
    barangayId: z.string().trim().min(1).max(128).optional(),
    callerPhone: z
      .string()
      .regex(/^\+[1-9]\d{1,14}$/)
      .optional(),
    trapped: z.boolean(),
    hurt: z.boolean(),
    people: z.number().int().min(1).max(MAX_PEOPLE_NEEDING_HELP).optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

type Call = z.infer<typeof schema>

/** The same words a report from the citizen app would use. */
function toPayload(call: Call, pin: NonNullable<Call['location']>): InboxPayload {
  const { location, landmark, people, callerPhone } = call
  return {
    reportType: call.reportType,
    severity: call.severity,
    description: call.description,
    source: 'web',
    publicLocation: pin,
    ...(location && { exactLocation: location }),
    ...(landmark && { nearestLandmark: landmark }),
    triage: {
      peopleTrapped: call.trapped,
      peopleInjured: call.hurt,
      // Never 'approximate': that says the pin is where the caller is.
      locationConfidence: location ? 'exact' : 'manual',
      ...(people !== undefined && { peopleNeedingHelp: people }),
    },
    // Only the number is kept. This office has no way to send an SMS.
    ...(callerPhone && { contact: { phone: callerPhone, smsConsent: true as const } }),
  }
}

/**
 * Somebody called, came in, or was heard on the radio. It becomes the same
 * incident as a report from the citizen app, so everything else works on it.
 */
export async function logCallCore(
  db: Firestore,
  deps: AdminDeps<Call>,
): Promise<{ reportId: string }> {
  const { municipalityId, barangayId, location, actor } = deps
  if (!coversTown(actor.claims, municipalityId)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not your municipality')
  }
  return onceForAdmin(db, 'logCall', deps, async () => {
    const town = (await db.collection('municipalities').doc(municipalityId).get()).data()
    const middle = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === municipalityId)?.centroid
    const pin = location ?? middle
    if (!town || !pin)
      throw new BantayogError(BantayogErrorCode.MUNICIPALITY_NOT_FOUND, 'Unknown town')
    const at = deps.now.toMillis()
    const { reportId } = await materializeCitizenReportCore({
      db,
      reporterUid: actor.uid,
      takenBy: actor.uid,
      clientCreatedAt: at,
      publicRef: generatePublicRef(),
      // Nobody has this secret: the caller follows it by calling the office.
      secretHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
      correlationId: randomUUID(),
      municipalityId,
      municipalityLabel: typeof town.label === 'string' ? town.label : municipalityId,
      barangayId: barangayId ?? 'unknown',
      payload: toPayload(deps, pin),
      now: () => at,
    })
    return { reportId }
  })
}

export const logCall = adminCallable({
  name: 'logCall',
  roles: ['municipal_admin', 'provincial_superadmin'],
  schema,
  core: logCallCore,
})
