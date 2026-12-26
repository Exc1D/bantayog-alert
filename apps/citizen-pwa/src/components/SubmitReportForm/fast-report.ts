import type { MessageKey } from '../../utils/translations.js'
import { pickRescueDetails, type RescueDetails } from '../../services/rescue-details.js'
import { toCallablePhone, whatPhoneNeeds } from './PhoneField.js'
import { isWithThem, toReportPlace, whatPlaceNeeds, type PlaceAnswer } from './place.js'
import type { Step1Data, Step2Data } from './useReportWizard.js'

export interface FastReportAnswers {
  trapped: boolean
  injured: boolean
  /** '' when skipped: the report is then filed as "other". */
  reportType: string
  rescue: RescueDetails
  notes: string
  place: PlaceAnswer
  phone: string
}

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

/** The one thing rescuers cannot do without that is still missing. */
export function whatFastReportNeeds(answers: FastReportAnswers): MessageKey | null {
  if (!answers.trapped && !answers.injured) return 'fast.missingWho'
  // The phone's own spot is a guess: the people may be in another town.
  if (!answers.place.choice) return 'fast.missingWhere'
  return whatPlaceNeeds(answers.place) ?? whatPhoneNeeds(answers.phone)
}

/**
 * Turns the fast screen's answers into the same data the full form produces,
 * so both paths share one draft, outbox and SMS fallback. Null while
 * something from whatFastReportNeeds is missing.
 */
export function buildFastReport(
  answers: FastReportAnswers,
): { step1: Step1Data; step2: Step2Data } | null {
  const place = toReportPlace(answers.place)
  const reporterMsisdn = toCallablePhone(answers.phone)
  if (whatFastReportNeeds(answers) || !place || !reporterMsisdn) return null

  const rescue = {
    ...pickRescueDetails(answers.rescue),
    ...isWithThem(answers.place.choice),
  }
  const notes = answers.notes.trim()
  return {
    step1: {
      reportType: answers.reportType || 'other',
      description: describeFastReport({ ...answers, rescue }),
      peopleTrapped: answers.trapped,
      peopleInjured: answers.injured,
      ...(notes ? { urgencyReason: notes } : {}),
      ...(Object.keys(rescue).length > 0 ? { rescue } : {}),
      photoFile: null,
    },
    step2: { ...place, reporterMsisdn },
  }
}
