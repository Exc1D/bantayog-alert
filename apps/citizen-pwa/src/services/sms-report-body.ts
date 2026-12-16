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
    draft.barangay ? `Brgy ${draft.barangay}` : '',
    draft.nearestLandmark ? `near ${draft.nearestLandmark}` : '',
  ]
    .filter(Boolean)
    .join(', ')

  return [
    `BANTAYOG ${draft.publicRef.toUpperCase()}`,
    flags.length > 0 ? `${type} - PEOPLE ${flags.join(', ')}` : type,
    description.length > MAX_DESCRIPTION_CHARS
      ? `${description.slice(0, MAX_DESCRIPTION_CHARS - 3)}...`
      : description,
    urgencyReason ? `Why urgent: ${urgencyReason}` : '',
    place,
    // 5 decimals is about 1 m: precise enough, and short.
    draft.location ? `GPS ${draft.location.lat.toFixed(5)},${draft.location.lng.toFixed(5)}` : '',
    draft.contact ? `Callback ${draft.contact.phone}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}
