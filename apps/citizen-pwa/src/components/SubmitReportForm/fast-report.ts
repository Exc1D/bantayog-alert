import { CAMARINES_NORTE_MUNICIPALITIES, normalizeMsisdn } from '@bantayog/shared-validators'
import { pickRescueDetails, type RescueDetails } from '../../services/rescue-details.js'
import type { Step1Data, Step2Data } from './useReportWizard.js'

export type FastLocation =
  | { method: 'gps'; location: { lat: number; lng: number } }
  | { method: 'manual'; municipalityId: string; barangay?: string; landmark?: string }

export interface FastReportAnswers {
  trapped: boolean
  injured: boolean
  /** Optional: an untyped fast report is filed as "other". */
  reportType?: string
  rescue: RescueDetails
  notes: string
  location: FastLocation | null
  phone: string
}

export type FastReportResult =
  | { status: 'ok'; step1: Step1Data; step2: Step2Data }
  | { status: 'error'; field: 'who' | 'location' | 'phone'; message: string }

/**
 * The fast path asks for no free text, so the queue still needs a readable
 * one-line description. Built only from the citizen's own answers.
 */
export function describeFastReport({
  trapped,
  injured,
  rescue,
}: Pick<FastReportAnswers, 'trapped' | 'injured' | 'rescue'>): string {
  const count = rescue.peopleNeedingHelp
  // One person can be both trapped and hurt: only the headcount makes it plural.
  const who = count !== undefined && count > 1 ? 'people are' : 'someone is'
  const what = trapped && injured ? 'trapped and hurt' : trapped ? 'trapped' : 'hurt'
  const howMany =
    count === undefined
      ? ''
      : ` ${String(count)} ${count === 1 ? 'person needs' : 'people need'} help.`
  return `Fast report: ${who} ${what}.${howMany}`
}

/**
 * Turns the fast screen's answers into the same Step1Data/Step2Data the full
 * wizard produces, so both paths share one draft, outbox and SMS fallback.
 */
export function buildFastReport(answers: FastReportAnswers): FastReportResult {
  if (!answers.trapped && !answers.injured) {
    return { status: 'error', field: 'who', message: 'Tap who needs help: trapped, hurt, or both.' }
  }

  const step2Location = resolveLocation(answers.location, answers.rescue.reporterOnScene)
  if (!step2Location) {
    return {
      status: 'error',
      field: 'location',
      message: 'Share your location, or pick the municipality where they are.',
    }
  }

  const phone = tryNormalizeMsisdn(answers.phone)
  if (!phone) {
    return {
      status: 'error',
      field: 'phone',
      message: 'Enter a PH mobile number rescuers can call, e.g. 0917 123 4567.',
    }
  }

  const rescue = pickRescueDetails(answers.rescue)
  const notes = answers.notes.trim()
  // An empty string means the citizen skipped the question.
  const reportType = answers.reportType?.trim() ? answers.reportType : 'other'
  return {
    status: 'ok',
    step1: {
      reportType,
      description: describeFastReport({ ...answers, rescue }),
      peopleTrapped: answers.trapped,
      peopleInjured: answers.injured,
      ...(notes ? { urgencyReason: notes } : {}),
      ...(Object.keys(rescue).length > 0 ? { rescue } : {}),
      photoFile: null,
    },
    // reporterName is never sent to the server, so the fast path does not ask.
    step2: { ...step2Location, reporterName: '', reporterMsisdn: phone },
  }
}

function resolveLocation(
  location: FastLocation | null,
  reporterOnScene: boolean | undefined,
): Omit<Step2Data, 'reporterName' | 'reporterMsisdn'> | null {
  if (!location) return null
  if (location.method === 'gps') {
    return {
      location: location.location,
      locationMethod: 'gps',
      // A GPS fix is where the phone is. Unless the reporter says they are with
      // the people, it is only near them; the server then asks for a follow-up.
      locationConfidence: reporterOnScene === true ? 'exact' : 'approximate',
    }
  }

  const municipality = CAMARINES_NORTE_MUNICIPALITIES.find((m) => m.id === location.municipalityId)
  if (!municipality) return null
  const barangay = location.barangay?.trim()
  const landmark = location.landmark?.trim()
  return {
    location: municipality.centroid,
    locationMethod: 'manual',
    locationConfidence: 'manual',
    municipalityId: municipality.id,
    municipalityLabel: municipality.label,
    ...(barangay ? { barangayId: barangay } : {}),
    ...(landmark ? { nearestLandmark: landmark } : {}),
  }
}

function tryNormalizeMsisdn(raw: string): string | null {
  if (!raw.trim()) return null
  try {
    return normalizeMsisdn(raw)
  } catch {
    return null
  }
}
