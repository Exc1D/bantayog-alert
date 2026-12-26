import { PEOPLE_POSITION_LABELS, VULNERABLE_GROUP_LABELS } from '@bantayog/shared-validators'
import type { Draft } from './draft-store'

// ASCII only: one non-GSM character (like an ellipsis) forces the whole SMS
// into UCS-2, cutting each segment from 160 to 70 characters.
const MAX_DESCRIPTION_CHARS = 280

/**
 * Pre-filled text for the "Send by SMS" fallback. When mobile data is down
 * SMS often still works, and a citizen in an emergency should not have to
 * retype the report. Ordered by what a dispatcher reads first.
 */
export function buildSmsReportBody(draft: Draft): string {
  const flags = [
    draft.triage?.peopleTrapped ? 'TRAPPED' : '',
    draft.triage?.peopleInjured ? 'INJURED' : '',
  ].filter(Boolean)
  const type = draft.reportType.replaceAll('_', ' ').toUpperCase()
  const description = draft.description.trim()
  const urgencyReason = draft.triage?.urgencyReason?.trim()
  const place = [
    draft.barangayId ? `Brgy ${draft.barangayId}` : '',
    draft.municipalityLabel ?? '',
    draft.nearestLandmark ? `near ${draft.nearestLandmark}` : '',
  ]
    .filter(Boolean)
    .join(', ')

  return [
    `BANTAYOG ${draft.publicRef.toUpperCase()}`,
    flags.length > 0 ? `${type} - PEOPLE ${flags.join(', ')}` : type,
    describePeople(draft),
    draft.triage?.reporterOnScene === false ? 'Reporter is not with them' : '',
    description.length > MAX_DESCRIPTION_CHARS
      ? `${description.slice(0, MAX_DESCRIPTION_CHARS - 3)}...`
      : description,
    urgencyReason ? `Why urgent: ${urgencyReason}` : '',
    place,
    // A town picked by hand carries the town center, not where it is happening.
    // 5 decimals is about 1 m: precise enough, and short.
    draft.location && draft.triage?.locationConfidence !== 'manual'
      ? `GPS ${draft.location.lat.toFixed(5)},${draft.location.lng.toFixed(5)}`
      : '',
    draft.contact ? `Callback ${draft.contact.phone}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

// A draft saved by another app version can hold a value this one has no
// label for: skip it rather than lose the SMS fallback.
function labelFor(labels: Readonly<Record<string, string>>, value: string | undefined): string {
  return value !== undefined && Object.hasOwn(labels, value) ? (labels[value] ?? '') : ''
}

// "4 people, older adult, child or infant, on the roof". Commas, not "·":
// the SMS must stay GSM-7.
function describePeople(draft: Draft): string {
  const triage = draft.triage
  if (!triage) return ''
  const count = triage.peopleNeedingHelp
  return [
    count === undefined ? '' : count === 1 ? '1 person' : `${String(count)} people`,
    ...(triage.vulnerableGroups ?? []).map((group) => labelFor(VULNERABLE_GROUP_LABELS, group)),
    labelFor(PEOPLE_POSITION_LABELS, triage.peoplePosition),
  ]
    .map((part) => part.toLowerCase())
    .filter(Boolean)
    .join(', ')
}
