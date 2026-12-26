import { startTransition, useEffect, useRef, useState } from 'react'
import type { ReportType } from '@bantayog/shared-types'
import { normalizeMsisdn } from '@bantayog/shared-validators'
import { compressImage } from '@bantayog/shared-ui/image-compress'

import type { Draft, LocationConfidence } from '../../services/draft-store.js'
import { deriveReportSeverity } from '../../services/report-severity.js'
import { createDraft, type CreateDraftInput } from '../../services/submit-report.js'
import { pickRescueDetails, type RescueDetails } from '../../services/rescue-details.js'
import { choiceOf, isWithThem } from './place.js'
import { useReportScreens, type FastReportPreset, type WizardStep } from './useReportScreens.js'
import { forgetReportAnswers } from '../../lib/visit-store.js'
import { wizardSnapshot, type WizardSnapshot } from '../../services/wizard-snapshot.js'

export interface Step1Data {
  reportType: string
  description: string
  peopleInjured: boolean
  peopleTrapped: boolean
  /** False both ways can mean "nobody" or "not asked yet". Only this tells them apart. */
  hasAnsweredPeople?: boolean
  urgencyReason?: string
  rescue?: RescueDetails
  photoFile: File | null
}

export interface Step2Data {
  location: { lat: number; lng: number }
  reporterMsisdn: string
  locationMethod: 'gps' | 'manual'
  locationConfidence: LocationConfidence
  municipalityId?: string
  municipalityLabel?: string
  barangayId?: string
  nearestLandmark?: string
}

interface FormData {
  step1: Step1Data | null
  step2: Step2Data | null
}

type ValidReportType =
  | 'flood'
  | 'fire'
  | 'accident'
  | 'typhoon'
  | 'landslide'
  | 'structural'
  | 'public_disturbance'
  | 'other'

const VALID_REPORT_TYPES = new Set<ValidReportType>([
  'flood',
  'fire',
  'accident',
  'typhoon',
  'landslide',
  'structural',
  'public_disturbance',
  'other',
] as const)

export interface UseReportWizardOptions {
  onNavigateHome: () => void
  /** `need` from the link that opened the report: goes straight to the fast report. */
  linkedNeed?: string | null
  /** `type` from the link that opened the report: arrives with that type chosen. */
  linkedType?: string | null
}

/**
 * The link says what the person needs now, so its type wins over a saved
 * draft's. The words they already wrote are kept, on step 1 where they show.
 */
function applyLinkedType(
  saved: { step: WizardStep; formData: FormData },
  linkedType: string | null,
): { step: WizardStep; formData: FormData } {
  if (!linkedType || !isValidReportType(linkedType)) return saved
  if (saved.formData.step1?.reportType === linkedType) return saved
  const step1 = saved.formData.step1 ?? EMPTY_STEP1_DATA
  return { step: 1, formData: { ...saved.formData, step1: { ...step1, reportType: linkedType } } }
}

export const EMPTY_STEP1_DATA: Step1Data = {
  reportType: '',
  description: '',
  peopleInjured: false,
  peopleTrapped: false,
  photoFile: null,
}

export function useReportWizard({
  onNavigateHome,
  linkedNeed = null,
  linkedType = null,
}: UseReportWizardOptions) {
  const screens = useReportScreens(linkedNeed)
  const { step } = screens
  const [hasLoadedSnapshot, setHasLoadedSnapshot] = useState(false)
  const [formData, setFormData] = useState<FormData>({ step1: null, step2: null })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [isCreatingDraft, setIsCreatingDraft] = useState(false)
  const [hasDraftError, setHasDraftError] = useState(false)
  // A double tap lands before the disabled button re-renders; two drafts would
  // be two reports in the queue. Re-armed only when saving fails.
  const isSavingRef = useRef(false)
  // Answers are remembered through a reload, not beyond the report itself.
  useEffect(() => forgetReportAnswers, [])

  // Resume an in-progress wizard from a prior session (refresh, accidental close).
  // photoFile is intentionally not persisted; the user re-attaches if needed.
  useEffect(() => {
    let cancelled = false
    void wizardSnapshot
      .load()
      .then(async (snap) => {
        if (cancelled) return
        const saved = snap
          ? hydrateWizardSnapshot(snap)
          : { step: 1 as const, formData: { step1: null, step2: null } }
        const opening = applyLinkedType(saved, linkedType)
        setFormData(opening.formData)
        // Picked up again later: Back should still go through each question.
        if (!screens.hasHistory && !screens.fastPreset) {
          if (opening.step > 1) await screens.open({ step: 2 })
          if (opening.step > 2) await screens.open({ step: 3 })
        }
        // The router changes screens in a transition. Joining it keeps the first
        // question from flashing by before the saved one opens.
        startTransition(() => {
          setHasLoadedSnapshot(true)
        })
      })
      .catch(() => {
        if (!cancelled) setHasLoadedSnapshot(true)
      })
    return () => {
      cancelled = true
    }
    // The link is read once, on arrival: the person may then pick another type.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Persist after load + on every step/formData change. The gate prevents the
  // initial empty state from clobbering a fresh resume.
  useEffect(() => {
    if (!hasLoadedSnapshot) return
    void wizardSnapshot.save({
      step,
      step1: formData.step1
        ? {
            reportType: formData.step1.reportType,
            description: formData.step1.description,
            peopleInjured: formData.step1.peopleInjured,
            peopleTrapped: formData.step1.peopleTrapped,
            hasAnsweredPeople: formData.step1.hasAnsweredPeople ?? false,
            ...(formData.step1.urgencyReason
              ? { urgencyReason: formData.step1.urgencyReason }
              : {}),
            ...(formData.step1.rescue ? { rescue: formData.step1.rescue } : {}),
          }
        : null,
      step2: formData.step2,
    })
  }, [hasLoadedSnapshot, step, formData])

  const handleStep1Change = (data: Step1Data) => {
    setFormData((prev) => ({ ...prev, step1: data }))
  }

  const handleStep1Next = (data: Step1Data) => {
    setFormData((prev) => ({ ...prev, step1: data }))
    if (screens.editing) screens.goBack()
    else screens.goToStep(2)
  }

  const handleStep2Next = (data: Step2Data) => {
    setFormData((prev) => ({ ...prev, step2: data }))
    if (screens.editing) screens.goBack()
    else screens.goToStep(3)
  }

  // One path from wizard data to a saved draft, shared by the full and fast
  // reports, so both get the same outbox, retries and SMS fallback.
  const submitDraft = async (step1: Step1Data, step2: Step2Data) => {
    if (isSavingRef.current) return
    isSavingRef.current = true
    setIsCreatingDraft(true)
    setHasDraftError(false)

    try {
      const photo = await resolveDraftPhoto(step1.photoFile)
      const input = buildCreateDraftInput(step1, step2, photo)
      const { draft: created, secret: draftSecret } = await createDraft(input)

      setDraft(created)
      setSecret(draftSecret)
      screens.goToStart()
      forgetReportAnswers()
      // Prevent stale snapshot from causing a second draft on refresh.
      await wizardSnapshot.clear()
    } catch (err: unknown) {
      console.error('[useReportWizard] could not save the report', err)
      isSavingRef.current = false
      setHasDraftError(true)
    } finally {
      setIsCreatingDraft(false)
    }
  }

  const handleStep3Submit = async () => {
    const { step1, step2 } = formData
    if (!step1 || !step2) return
    await submitDraft(withReporterPlace(step1, step2), step2)
  }

  const startFastReport = (preset: FastReportPreset) => {
    setHasDraftError(false)
    void screens.open({ fast: preset })
  }

  const handleFastBack = () => {
    setHasDraftError(false)
    if (screens.isFirst) onNavigateHome()
    else screens.goBack()
  }

  const handleFastSubmit = (step1: Step1Data, step2: Step2Data) => submitDraft(step1, step2)

  const handleStep1Back = () => {
    // Words are kept: the app offers to finish or discard them. A type that was
    // only tapped is not worth coming back to.
    if (!formData.step1?.description) void wizardSnapshot.clear()
    onNavigateHome()
  }

  // The outbox saves the report to "My reports" (with its tracking secret) when
  // the server confirms, whether that happens here or later in the background.
  const handleSubmissionSuccess = () => {
    void wizardSnapshot.clear()
  }

  return {
    hasLoadedSnapshot,
    step,
    formData,
    draft,
    secret,
    isCreatingDraft,
    hasDraftError,
    fastReportPreset: screens.fastPreset,
    editing: screens.editing,
    goToStep: screens.goToStep,
    editStep: (editing: 1 | 2) => void screens.open({ edit: editing }),
    leaveEdit: screens.goBack,
    handleStep1Change,
    handleStep1Next,
    handleStep2Next,
    handleStep3Submit,
    handleStep1Back,
    handleSubmissionSuccess,
    startFastReport,
    handleFastBack,
    handleFastSubmit,
  }
}

function hydrateWizardSnapshot(snapshot: WizardSnapshot): { step: WizardStep; formData: FormData } {
  const legacyPatientCount = readLegacyPatientCount(snapshot.step2)
  const step1 = snapshot.step1
    ? buildStep1DataFromSnapshot(snapshot.step1, legacyPatientCount, snapshot.step > 1)
    : null
  const step2 = snapshot.step2 && step1 ? buildStep2DataFromSnapshot(snapshot.step2) : null

  return {
    step: clampRestoredStep(snapshot.step, step1, step2),
    formData: {
      step1,
      step2,
    },
  }
}

function clampRestoredStep(
  snapshotStep: unknown,
  step1: Step1Data | null,
  step2: Step2Data | null,
): WizardStep {
  const restoredStep = snapshotStep === 3 ? 3 : snapshotStep === 2 ? 2 : 1
  const maxRestorableStep = step1?.description ? (step2 ? 3 : 2) : 1
  return Math.min(restoredStep, maxRestorableStep) as WizardStep
}

function readPeople(
  step1: NonNullable<WizardSnapshot['step1']>,
  legacyPatientCount: number,
  hasPassedStep1: boolean,
): Pick<Step1Data, 'peopleInjured' | 'peopleTrapped' | 'hasAnsweredPeople'> {
  const peopleInjured = readSnapshotBoolean(step1.peopleInjured) ?? legacyPatientCount > 0
  const peopleTrapped = readSnapshotBoolean(step1.peopleTrapped) ?? false
  return {
    peopleInjured,
    peopleTrapped,
    hasAnsweredPeople:
      hasPassedStep1 || step1.hasAnsweredPeople === true || peopleInjured || peopleTrapped,
  }
}

function buildStep1DataFromSnapshot(
  step1: NonNullable<WizardSnapshot['step1']>,
  legacyPatientCount: number,
  hasPassedStep1: boolean,
): Step1Data | null {
  const reportType = readNonEmptyString(step1.reportType)
  const description = readNonEmptyString(step1.description) ?? ''
  const urgencyReason = readNonEmptyString(step1.urgencyReason)
  const rescue = pickRescueDetails(step1.rescue)

  if (!reportType || !isValidReportType(reportType)) {
    return null
  }

  return {
    reportType,
    description,
    ...readPeople(step1, legacyPatientCount, hasPassedStep1),
    ...(urgencyReason ? { urgencyReason } : {}),
    ...(Object.keys(rescue).length > 0 ? { rescue } : {}),
    photoFile: null,
  }
}

function buildStep2DataFromSnapshot(step2: NonNullable<WizardSnapshot['step2']>): Step2Data | null {
  const location = readSnapshotLocation(step2.location)
  const reporterMsisdn = readNonEmptyString(step2.reporterMsisdn)
  const municipalityId = readNonEmptyString(step2.municipalityId)
  const municipalityLabel = readNonEmptyString(step2.municipalityLabel)
  const barangayId = readNonEmptyString(step2.barangayId)
  const nearestLandmark = readNonEmptyString(step2.nearestLandmark)

  if (!location || !reporterMsisdn) {
    return null
  }

  return {
    location,
    reporterMsisdn,
    locationMethod: readLocationMethod(step2.locationMethod),
    locationConfidence: readLocationConfidence(step2.locationConfidence),
    ...(municipalityId ? { municipalityId } : {}),
    ...(municipalityLabel ? { municipalityLabel } : {}),
    ...(barangayId ? { barangayId } : {}),
    ...(nearestLandmark ? { nearestLandmark } : {}),
  }
}

/**
 * "Where is it?" also says whether the reporter is with the people who need
 * help. Without anyone hurt or trapped there is nobody to be with.
 */
function withReporterPlace(step1: Step1Data, step2: Step2Data): Step1Data {
  const { rescue: answered, ...rest } = step1
  if (!step1.peopleInjured && !step1.peopleTrapped) return rest
  return { ...rest, rescue: { ...answered, ...isWithThem(choiceOf(step2)) } }
}

async function resolveDraftPhoto(photoFile: File | null): Promise<Blob | undefined> {
  if (!photoFile) return undefined
  try {
    return await compressImage(photoFile)
  } catch (compressErr) {
    console.warn('Image compression failed, using original:', compressErr)
    return photoFile
  }
}

function buildCreateDraftInput(
  step1: Step1Data,
  step2: Step2Data,
  photo: Blob | undefined,
): CreateDraftInput {
  return {
    reportType: step1.reportType as ReportType,
    // barangayId holds the barangay name when selected; fall back to municipality label.
    barangay: step2.barangayId ?? step2.municipalityLabel ?? '',
    description: step1.description.trim(),
    severity: deriveReportSeverity({
      reportType: step1.reportType,
      peopleInjured: step1.peopleInjured,
      peopleTrapped: step1.peopleTrapped,
    }),
    triage: buildDraftTriage(step1, step2),
    location: step2.location,
    clientDraftRef: crypto.randomUUID(),
    ...(step2.municipalityId ? { municipalityId: step2.municipalityId } : {}),
    ...(step2.municipalityLabel ? { municipalityLabel: step2.municipalityLabel } : {}),
    ...(step2.barangayId ? { barangayId: step2.barangayId } : {}),
    ...(step2.nearestLandmark ? { nearestLandmark: step2.nearestLandmark } : {}),
    ...buildContact(step2.reporterMsisdn),
    ...(photo ? { photo } : {}),
  }
}

// The consent before sending covers sharing this number with responders,
// hence smsConsent: true. No texts are sent yet, and none are promised.
// A number restored from an old snapshot may be unnormalized; drop it if invalid.
function buildContact(reporterMsisdn: string): Pick<CreateDraftInput, 'contact'> {
  try {
    return { contact: { phone: normalizeMsisdn(reporterMsisdn), smsConsent: true } }
  } catch {
    return {}
  }
}

function buildDraftTriage(
  step1: Step1Data,
  step2: Step2Data,
): NonNullable<CreateDraftInput['triage']> {
  const urgencyReason = step1.urgencyReason?.trim()
  return {
    peopleInjured: step1.peopleInjured,
    peopleTrapped: step1.peopleTrapped,
    locationConfidence: step2.locationConfidence,
    ...(urgencyReason ? { urgencyReason } : {}),
    ...pickRescueDetails(step1.rescue),
  }
}

function readSnapshotString(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() : undefined
}

function readNonEmptyString(value: unknown): string | undefined {
  const text = readSnapshotString(value)
  if (text === undefined || text === '') return undefined
  return text
}

function readSnapshotBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

function isValidReportType(value: string): value is ValidReportType {
  return VALID_REPORT_TYPES.has(value as ValidReportType)
}

function readSnapshotLocation(value: unknown): { lat: number; lng: number } | null {
  if (value === null || typeof value !== 'object' || !hasLatAndLng(value)) {
    return null
  }

  const { lat, lng } = value
  const normalizedLat = readSnapshotCoordinate(lat, -90, 90)
  const normalizedLng = readSnapshotCoordinate(lng, -180, 180)
  if (normalizedLat === null || normalizedLng === null) {
    return null
  }

  return { lat: normalizedLat, lng: normalizedLng }
}

function hasLatAndLng(value: object): value is { lat: unknown; lng: unknown } {
  return 'lat' in value && 'lng' in value
}

function readSnapshotCoordinate(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    return null
  }
  return value
}

function readLocationMethod(value: unknown): Step2Data['locationMethod'] {
  return value === 'gps' || value === 'manual' ? value : 'manual'
}

function readLocationConfidence(value: unknown): LocationConfidence {
  if (value === 'exact' || value === 'approximate' || value === 'manual') {
    return value
  }
  return 'manual'
}

function readLegacyPatientCount(step2: unknown): number {
  if (step2 === null || typeof step2 !== 'object' || !('patientCount' in step2)) {
    return 0
  }
  const { patientCount } = step2 as { patientCount?: unknown }
  return typeof patientCount === 'number' ? patientCount : 0
}
