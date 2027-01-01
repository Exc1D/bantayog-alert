import { z } from 'zod'
import { msisdnPhSchema } from './msisdn.js'

const reportOpsReportTypeSchema = z.enum([
  'flood',
  'fire',
  'earthquake',
  'typhoon',
  'landslide',
  'storm_surge',
  'medical',
  'accident',
  'structural',
  'security',
  'other',
])

/** For responders: what an alert and the responder app call it. */
export const REPORT_TYPES_IN_FILIPINO: Record<string, string> = {
  flood: 'Baha',
  fire: 'Sunog',
  earthquake: 'Lindol',
  typhoon: 'Bagyo',
  landslide: 'Pagguho ng lupa',
  storm_surge: 'Daluyong',
  medical: 'Medikal na emergency',
  accident: 'Aksidente',
  structural: 'Sirang gusali',
  security: 'Krimen o gulo',
  other: 'Emergency',
} satisfies Record<z.infer<typeof reportOpsReportTypeSchema>, string>

const locationConfidenceSchema = z.enum(['exact', 'approximate', 'manual'])

// People who cannot wade or walk out on their own; they change what a team brings.
// 'child' includes infants.
export const vulnerableGroupSchema = z.enum(['older_adult', 'child', 'pwd', 'pregnant'])

// Where the people at risk are now. In a rising flood, roof vs ground floor
// decides boat vs wading team and how urgent the rescue is.
export const peoplePositionSchema = z.enum(['roof', 'upper_floor', 'ground_floor'])

export const MAX_PEOPLE_NEEDING_HELP = 500

// One wording for citizens, admins and responders. Typed as Record so a value
// added to the enum fails typecheck until it has a label.
export const VULNERABLE_GROUP_LABELS: Record<VulnerableGroup, string> = {
  older_adult: 'Older adult',
  child: 'Child or infant',
  pwd: 'Person with disability',
  pregnant: 'Pregnant',
}

export const PEOPLE_POSITION_LABELS: Record<PeoplePosition, string> = {
  roof: 'On the roof',
  upper_floor: 'Upper floor',
  ground_floor: 'Ground floor',
}

// Rescue details are all optional so a panicked reporter who skips them can
// still send. No names or identities: only what a rescue team plans around.
export const reportTriageSchema = z
  .object({
    peopleInjured: z.boolean(),
    peopleTrapped: z.boolean(),
    locationConfidence: locationConfidenceSchema,
    urgencyReason: z.string().trim().min(1).max(500).optional(),
    peopleNeedingHelp: z.number().int().min(1).max(MAX_PEOPLE_NEEDING_HELP).optional(),
    vulnerableGroups: z
      .array(vulnerableGroupSchema)
      .max(vulnerableGroupSchema.options.length)
      .optional(),
    peoplePosition: peoplePositionSchema.optional(),
    // false = reporting for someone elsewhere: the device GPS and the callback
    // number belong to the reporter, not to the people who need help.
    reporterOnScene: z.boolean().optional(),
  })
  .strict()

export const hazardTagSchema = z
  .object({
    hazardZoneId: z.string().min(1),
    geohash: z.string().length(6),
    hazardType: z.enum(['flood', 'landslide', 'storm_surge']),
  })
  .strict()

export const reportDocSchema = z
  .object({
    municipalityId: z.string().min(1),
    barangayId: z.string().min(1),
    reporterRole: z.enum(['citizen', 'responder']),
    reportType: z.enum([
      'flood',
      'fire',
      'earthquake',
      'typhoon',
      'landslide',
      'storm_surge',
      'medical',
      'accident',
      'structural',
      'security',
      'other',
    ]),
    severity: z.enum(['low', 'medium', 'high']),
    status: z.enum([
      'draft_inbox',
      'new',
      'awaiting_verify',
      'verified',
      'assigned',
      'acknowledged',
      'en_route',
      'on_scene',
      'resolved',
      'closed',
      'reopened',
      'rejected',
      'cancelled',
      'cancelled_false_report',
      'merged_as_duplicate',
    ]),
    publicLocation: z
      .object({
        lat: z.number(),
        lng: z.number(),
      })
      .strict(),
    mediaRefs: z.array(z.string()).default([]),
    description: z.string().max(5000),
    submittedAt: z.number().int(),
    verifiedAt: z.number().int().optional(),
    retentionExempt: z.boolean().default(false),
    visibilityClass: z.enum(['internal', 'public_alertable']),
    visibility: z
      .object({
        scope: z.enum(['municipality', 'shared', 'provincial']),
        sharedWith: z.array(z.string()).default([]),
      })
      .strict(),
    source: z.enum(['web', 'sms', 'responder_witness']),
    hasPhotoAndGPS: z.boolean().default(false),
    schemaVersion: z.number().int().positive(),
    municipalityLabel: z.string().min(1).max(64),
    correlationId: z.uuid(),
  })
  .strict()

export const reportPrivateDocSchema = z
  .object({
    municipalityId: z.string().min(1),
    reporterUid: z.string().min(1),
    isPseudonymous: z.boolean(),
    publicTrackingRef: z.string().min(1),
    createdAt: z.number().int(),
    schemaVersion: z.number().int().positive(),
  })
  .strict()

export const reportOpsDocSchema = z
  .object({
    municipalityId: z.string().min(1),
    status: z.enum([
      'draft_inbox',
      'new',
      'awaiting_verify',
      'verified',
      'assigned',
      'acknowledged',
      'en_route',
      'on_scene',
      'resolved',
      'closed',
      'reopened',
      'rejected',
      'cancelled',
      'cancelled_false_report',
      'merged_as_duplicate',
    ]),
    severity: z.enum(['low', 'medium', 'high']),
    createdAt: z.number().int(),
    agencyIds: z.array(z.string()).default([]),
    activeResponderCount: z.number().int().nonnegative().default(0),
    requiresLocationFollowUp: z.boolean().default(false),
    // processInboxItemCore always writes reportType; .optional() preserves
    // backward-compat for report_ops docs written before Phase 5 PRE-B.
    reportType: reportOpsReportTypeSchema.optional(),
    triage: reportTriageSchema.optional(),
    nearestLandmark: z.string().max(200).optional(),
    locationGeohash: z.string().length(6).optional(),
    duplicateClusterId: z.string().optional(),
    hazardZoneIdList: z.array(z.string()).optional(),
    visibility: z
      .object({
        scope: z.enum(['municipality', 'shared', 'provincial']),
        sharedWith: z.array(z.string()).default([]),
      })
      .strict(),
    updatedAt: z.number().int(),
    schemaVersion: z.number().int().positive(),
  })
  .strict()

export const reportSharingDocSchema = z
  .object({
    ownerMunicipalityId: z.string().min(1),
    reportId: z.string().min(1),
    sharedWith: z.array(z.string()),
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
    schemaVersion: z.number().int().positive(),
  })
  .strict()

export const reportNoteDocSchema = z
  .object({
    reportId: z.string().min(1),
    authorUid: z.string().min(1),
    body: z.string().max(2000),
    createdAt: z.number().int(),
    schemaVersion: z.number().int().positive(),
  })
  .strict()

const feedbackCommentSchema = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((comment) => (comment === '' ? undefined : comment))

export const submitReportFeedbackInputSchema = z
  .object({
    reportId: z.string().min(1).max(128),
    addressed: z.boolean(),
    comment: feedbackCommentSchema,
  })
  .strict()

export const reportFeedbackDocSchema = z
  .object({
    reportId: z.string().min(1).max(128),
    reporterUid: z.string().min(1),
    addressed: z.boolean(),
    comment: z.string().max(500).optional(),
    submittedAt: z.number().int(),
    updatedAt: z.number().int(),
    schemaVersion: z.number().int().positive(),
  })
  .strict()

export const reportSharingEventDocSchema = z
  .object({
    targetMunicipalityId: z.string().min(1),
    sharedBy: z.string().min(1),
    sharedAt: z.number().int(),
    sharedReason: z.string().max(500).optional(),
    source: z.enum(['manual', 'auto']),
    schemaVersion: z.number().int().positive(),
  })
  .strict()

export const reportContactsDocSchema = z
  .object({
    reportId: z.string().min(1),
    reporterUid: z.string().min(1),
    reporterName: z.string().optional(),
    reporterPhoneHash: z.string().length(64),
    createdAt: z.number().int(),
    schemaVersion: z.number().int().positive(),
  })
  .strict()

export const reportLookupDocSchema = z
  .object({
    publicTrackingRef: z.string().regex(/^[a-z0-9]{8}$/),
    reportId: z.string().min(1),
    tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.number().int(),
    createdAt: z.number().int(),
    schemaVersion: z.number().int().positive(),
  })
  .strict()
  .refine((d) => d.expiresAt <= Date.now() + 365 * 24 * 60 * 60 * 1000, {
    path: ['expiresAt'],
    message: 'expiresAt must be within 365 days of validation',
  })

export const reportInboxDocSchema = z
  .object({
    reporterUid: z.string().min(1),
    clientCreatedAt: z.number().int(),
    idempotencyKey: z.string().min(1),
    publicRef: z.string().regex(/^[a-z0-9]{8}$/),
    secretHash: z.string().regex(/^[a-f0-9]{64}$/),
    correlationId: z.uuid(),
    payload: z.record(z.string(), z.unknown()),
    processedAt: z.number().int().optional(),
    processingStartedAt: z.number().int().nullable().optional(),
    lastProcessingFailedAt: z.number().int().optional(),
    lastProcessingError: z.string().optional(),
  })
  .strict()

export type HazardTag = z.infer<typeof hazardTagSchema>
export type ReportDoc = z.infer<typeof reportDocSchema>
export type ReportPrivateDoc = z.infer<typeof reportPrivateDocSchema>
export type ReportOpsDoc = z.infer<typeof reportOpsDocSchema>
export type ReportSharingDoc = z.infer<typeof reportSharingDocSchema>
export type ReportNoteDoc = z.infer<typeof reportNoteDocSchema>
export type SubmitReportFeedbackInput = z.infer<typeof submitReportFeedbackInputSchema>
export type ReportFeedbackDoc = z.infer<typeof reportFeedbackDocSchema>
export type ReportSharingEventDoc = z.infer<typeof reportSharingEventDocSchema>
export type ReportContactsDoc = z.infer<typeof reportContactsDocSchema>
export type ReportLookupDoc = z.infer<typeof reportLookupDocSchema>
export type ReportInboxDoc = z.infer<typeof reportInboxDocSchema>

export const inboxPayloadSchema = z
  .object({
    reportType: z.string().min(1).max(32),
    description: z.string().min(1).max(5000),
    severity: z.enum(['low', 'medium', 'high']),
    source: z.enum(['web', 'sms', 'responder_witness']),
    clientDraftRef: z.string().trim().min(1).max(256).optional(),
    publicLocation: z
      .object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .strict()
      .optional(),
    exactLocation: z
      .object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
      .strict()
      .optional(),
    pendingMediaIds: z.array(z.string().min(1)).max(20).optional(),
    municipalityId: z.string().min(1).optional(),
    barangayId: z.string().min(1).optional(),
    nearestLandmark: z.string().max(200).optional(),
    triage: reportTriageSchema.optional(),
    contact: z
      .object({
        phone: msisdnPhSchema,
        smsConsent: z.literal(true),
      })
      .strict()
      .optional(),
    followUpConsent: z.boolean().optional(),
  })
  .strict()

export type InboxPayload = z.infer<typeof inboxPayloadSchema>
export type ReportTriage = z.infer<typeof reportTriageSchema>
export type VulnerableGroup = z.infer<typeof vulnerableGroupSchema>
export type PeoplePosition = z.infer<typeof peoplePositionSchema>

/** The optional "who needs help, and where" answers that follow "trapped / injured". */
export type RescueDetails = Pick<
  ReportTriage,
  'peopleNeedingHelp' | 'vulnerableGroups' | 'peoplePosition' | 'reporterOnScene'
>

/**
 * Keeps only well-formed rescue details, each checked on its own, so one bad
 * value costs that detail and never the rest. The one reading of these answers
 * for the citizen app (before anything is stored or sent) and for the server
 * (when it copies them onto a dispatch), so the two never disagree.
 */
export function pickRescueDetails(source: unknown): RescueDetails {
  if (source === null || typeof source !== 'object') return {}
  const value = source as Record<string, unknown>
  const detail = reportTriageSchema.shape
  const peopleNeedingHelp = detail.peopleNeedingHelp.safeParse(value.peopleNeedingHelp).data
  const peoplePosition = detail.peoplePosition.safeParse(value.peoplePosition).data
  const reporterOnScene = detail.reporterOnScene.safeParse(value.reporterOnScene).data
  const vulnerableGroups = readVulnerableGroups(value.vulnerableGroups)
  return {
    ...(peopleNeedingHelp !== undefined ? { peopleNeedingHelp } : {}),
    ...(vulnerableGroups.length > 0 ? { vulnerableGroups } : {}),
    ...(peoplePosition !== undefined ? { peoplePosition } : {}),
    ...(reporterOnScene !== undefined ? { reporterOnScene } : {}),
  }
}

function readVulnerableGroups(value: unknown): VulnerableGroup[] {
  if (!Array.isArray(value)) return []
  const known = value.filter(
    (group): group is VulnerableGroup => vulnerableGroupSchema.safeParse(group).success,
  )
  return [...new Set(known)]
}
