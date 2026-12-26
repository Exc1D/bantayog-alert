import { z } from 'zod'
import { pinSchema } from './place.js'
import {
  MAX_PEOPLE_NEEDING_HELP,
  peoplePositionSchema,
  pickRescueDetails,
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
  const details = pickRescueDetails(triage)

  // Only people at risk count. Position and "reporter on scene" ride along,
  // but alone they would put a red alert on every report.
  const peopleAtRisk =
    triage.peopleTrapped ||
    triage.peopleInjured ||
    urgencyReason !== '' ||
    details.peopleNeedingHelp !== undefined ||
    details.vulnerableGroups !== undefined
  if (!peopleAtRisk) return undefined

  return {
    trapped: triage.peopleTrapped,
    injured: triage.peopleInjured,
    ...(urgencyReason ? { urgencyReason } : {}),
    ...details,
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => asRecord(value) !== undefined

const distinct = <T>(values: T[]): T[] => [...new Set(values)]

/** The facts of a report, made worse by whatever the reports joined into it say. */
function worstTriage(own: unknown, joined: Record<string, unknown>[]): unknown {
  if (joined.length === 0) return own
  const all = [asRecord(own) ?? {}, ...joined]
  const details = all.map(pickRescueDetails)
  const counts = details.flatMap(({ peopleNeedingHelp }) => peopleNeedingHelp ?? [])
  const groups = distinct(details.flatMap(({ vulnerableGroups }) => vulnerableGroups ?? []))
  // The schema lists the most dangerous position first.
  const position = peoplePositionSchema.options.find((option) =>
    details.some(({ peoplePosition }) => peoplePosition === option),
  )
  const reasons = distinct(
    all.flatMap(({ urgencyReason: words }) =>
      typeof words === 'string' && words.trim() ? [words.trim()] : [],
    ),
  )
  return {
    // Where the caller is belongs to the number the team gets: the first caller's.
    ...asRecord(own),
    peopleTrapped: all.some(({ peopleTrapped }) => peopleTrapped === true),
    peopleInjured: all.some(({ peopleInjured }) => peopleInjured === true),
    // Two callers count the same people, so the counts are never added up.
    ...(counts.length > 0 && { peopleNeedingHelp: Math.max(...counts) }),
    ...(groups.length > 0 && { vulnerableGroups: groups }),
    ...(position && { peoplePosition: position }),
    ...(reasons.length > 0 && { urgencyReason: reasons.join('. ') }),
  }
}

/**
 * The one reading of report_ops for "who is at risk here". A report that others
 * were joined into keeps the worst that any of them said, in `joined`, by report.
 */
export function lifeSafetyFromOps(ops: unknown): DispatchLifeSafety | undefined {
  const { triage, joined } = asRecord(ops) ?? {}
  const others = Object.values(asRecord(joined) ?? {}).map((one) => asRecord(one)?.triage)
  return lifeSafetyFromTriage(worstTriage(triage, others.filter(isRecord)))
}

/**
 * What changed for a team that is already going. Someone has to call them: a
 * message on a phone in a pocket is not enough. Worst first.
 */
export const teamNewsSchema = z.enum([
  'trapped',
  'hurt',
  // The caller who spoke of people in danger meant another incident.
  'taken_out',
  'people',
  'place',
  // It is not certain any more that the pin is right.
  'unsure',
  'landmark',
])
export type TeamNews = z.infer<typeof teamNewsSchema>

const dispatchIncidentSchema = z.object({
  reportType: z.string(),
  severity: z.string(),
  municipalityLabel: z.string(),
  barangayId: z.string(),
  /** The public pin, so the agency can see which of its people is nearest. */
  location: z.object({ lat: z.number(), lng: z.number() }).optional(),
  // A value this build does not know must not fail the whole dispatch.
  pin: pinSchema.optional().catch(undefined),
  landmark: z.string().optional().catch(undefined),
})

export type DispatchIncident = z.infer<typeof dispatchIncidentSchema>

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
    lifeSafety: dispatchLifeSafetySchema.optional(),
    incident: dispatchIncidentSchema.optional(),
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
