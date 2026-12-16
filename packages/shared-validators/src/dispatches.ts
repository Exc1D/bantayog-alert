import { z } from 'zod'
import {
  MAX_PEOPLE_NEEDING_HELP,
  peoplePositionSchema,
  reportTriageSchema,
  vulnerableGroupSchema,
  type VulnerableGroup,
} from './reports.js'

// Accepts both Firebase Storage and generic GCS URLs to support storage migration.
// The https://firebasestorage.googleapis.com/ domain is the standard Firebase Storage API endpoint.
// The https://storage.googleapis.com/ domain is the raw GCS API, used when we need
// direct GCS integration or during migration between storage backends.
const firebaseStorageUrl = z
  .string()
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  .url()
  .refine(
    (val) =>
      val.startsWith('https://firebasestorage.googleapis.com/') ||
      val.startsWith('https://storage.googleapis.com/'),
    {
      message:
        'Must be a Firebase Storage URL (https://firebasestorage.googleapis.com/...) or GCS URL (https://storage.googleapis.com/...)',
    },
  )

export const dispatchStatusSchema = z.enum([
  'pending',
  'accepted',
  'acknowledged',
  'en_route',
  'on_scene',
  'resolved',
  'declined',
  'timed_out',
  'cancelled',
  'superseded',
  'unable_to_complete',
  'needs_admin',
  'escalated',
])

export type DispatchStatus = z.infer<typeof dispatchStatusSchema>

// Copied from report_ops.triage at dispatch time: responders cannot read
// report_ops, and "people trapped" changes how a team approaches the scene.
// Deliberately not .strict(), and the enum fields drop values they don't know:
// responder builds already in the field parse dispatches with this schema, so
// a field or value added later must be dropped, not fail the whole dispatch.
export const dispatchLifeSafetySchema = z.object({
  trapped: z.boolean(),
  injured: z.boolean(),
  urgencyReason: z.string().max(500).optional(),
  peopleNeedingHelp: z.number().int().min(1).max(MAX_PEOPLE_NEEDING_HELP).optional(),
  vulnerableGroups: z
    .array(z.unknown())
    .transform((values) =>
      values.filter(
        (value): value is VulnerableGroup => vulnerableGroupSchema.safeParse(value).success,
      ),
    )
    .optional(),
  peoplePosition: peoplePositionSchema.optional().catch(undefined),
  reporterOnScene: z.boolean().optional(),
})

export type DispatchLifeSafety = z.infer<typeof dispatchLifeSafetySchema>

const MAX_URGENCY_REASON = 500

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined
}

function readVulnerableGroups(value: unknown): VulnerableGroup[] {
  if (!Array.isArray(value)) return []
  const known = value.filter(
    (group): group is VulnerableGroup => vulnerableGroupSchema.safeParse(group).success,
  )
  return [...new Set(known)]
}

/**
 * The single rule for "does this report have people at risk, and what do we
 * know about them". Used by the admin triage queue and by the responder brief
 * so the two never disagree. Reads report_ops.triage tolerantly: each detail is
 * validated on its own, so one malformed field never hides the "trapped" flag.
 */
export function lifeSafetyFromTriage(triageValue: unknown): DispatchLifeSafety | undefined {
  const triage = asRecord(triageValue)
  if (
    !triage ||
    typeof triage.peopleTrapped !== 'boolean' ||
    typeof triage.peopleInjured !== 'boolean'
  ) {
    return undefined
  }
  const urgencyReason =
    typeof triage.urgencyReason === 'string'
      ? triage.urgencyReason.trim().slice(0, MAX_URGENCY_REASON)
      : ''
  const detail = reportTriageSchema.shape
  const peopleNeedingHelp = detail.peopleNeedingHelp.safeParse(triage.peopleNeedingHelp).data
  const peoplePosition = detail.peoplePosition.safeParse(triage.peoplePosition).data
  const reporterOnScene = detail.reporterOnScene.safeParse(triage.reporterOnScene).data
  const vulnerableGroups = readVulnerableGroups(triage.vulnerableGroups)

  // Only people at risk count. Position and "reporter on scene" ride along,
  // but alone they would put a red alert on every report.
  const peopleAtRisk =
    triage.peopleTrapped ||
    triage.peopleInjured ||
    urgencyReason !== '' ||
    peopleNeedingHelp !== undefined ||
    vulnerableGroups.length > 0
  if (!peopleAtRisk) return undefined

  return {
    trapped: triage.peopleTrapped,
    injured: triage.peopleInjured,
    ...(urgencyReason ? { urgencyReason } : {}),
    ...(peopleNeedingHelp !== undefined ? { peopleNeedingHelp } : {}),
    ...(vulnerableGroups.length > 0 ? { vulnerableGroups } : {}),
    ...(peoplePosition !== undefined ? { peoplePosition } : {}),
    ...(reporterOnScene !== undefined ? { reporterOnScene } : {}),
  }
}

export const dispatchDocSchema = z
  .object({
    reportId: z.string().min(1),
    assignedTo: z.object({
      uid: z.string().min(1),
      agencyId: z.string().min(1),
      municipalityId: z.string().min(1),
    }),
    dispatchedBy: z.string().min(1),
    dispatchedByRole: z.enum(['municipal_admin', 'agency_admin']),
    dispatchedAt: z.number().int(),
    status: dispatchStatusSchema,
    statusUpdatedAt: z.number().int(),
    acknowledgementDeadlineAt: z.number().int(),
    acknowledgedAt: z.number().int().optional(),
    enRouteAt: z.number().int().optional(),
    onSceneAt: z.number().int().optional(),
    resolvedAt: z.number().int().optional(),
    cancelledAt: z.number().int().optional(),
    cancelledBy: z.string().optional(),
    cancelReason: z.string().optional(),
    timeoutReason: z.string().optional(),
    declineReason: z.string().optional(),
    resolutionSummary: z.string().optional(),
    proofPhotoUrl: firebaseStorageUrl.optional(),
    requestedByMunicipalAdmin: z.boolean().optional(),
    requestId: z.string().optional(),
    idempotencyKey: z.string().min(1),
    idempotencyPayloadHash: z.string().length(64),
    schemaVersion: z.number().int().positive(),
    // Copied from report_private.contactPhone so the assigned responder can
    // call the reporter. The erasure and retention sweeps set it to null, the
    // same convention they use on report_private. Plain string on purpose: a
    // stricter check that failed would make the whole dispatch unparseable in
    // the responder app.
    reporterContactPhone: z.string().nullable().optional(),
    lifeSafety: dispatchLifeSafetySchema.optional(),
  })
  .strict()

const advanceDispatchTargetSchema = z.enum(['acknowledged', 'en_route', 'on_scene', 'resolved'])

export const advanceDispatchRequestSchema = z
  .object({
    dispatchId: z.string().min(1),
    to: advanceDispatchTargetSchema,
    resolutionSummary: z.string().optional(),
    idempotencyKey: z.uuid(),
  })
  .strict()

export type AdvanceDispatchTarget = z.infer<typeof advanceDispatchTargetSchema>
export type AdvanceDispatchRequest = z.infer<typeof advanceDispatchRequestSchema>
export type DispatchDoc = z.infer<typeof dispatchDocSchema>
