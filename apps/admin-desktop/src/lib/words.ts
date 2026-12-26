import {
  PEOPLE_POSITION_LABELS,
  VULNERABLE_GROUP_LABELS,
  type DispatchLifeSafety,
} from '@bantayog/shared-validators'

/** Every phrase the screens share, so the same thing is never called two names. */

export function typeName(type: string): string {
  if (type === 'structural') return 'Damaged building'
  if (type === 'security') return 'Crime or disturbance'
  if (type === 'other') return 'Other problem'
  const words = type.replaceAll('_', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const TEAM_STATUS: Record<string, string> = {
  pending: 'Waiting for an answer',
  escalated: 'Waiting for an answer',
  accepted: 'Said yes',
  acknowledged: 'Said yes',
  en_route: 'On the way',
  on_scene: 'At the scene',
  resolved: 'Finished',
  declined: 'Said no',
  needs_admin: 'Did not answer',
  timed_out: 'Did not answer',
  unable_to_complete: 'Could not finish',
  cancelled: 'Called back',
  superseded: 'Replaced',
}

export const teamStatus = (status: string) => TEAM_STATUS[status] ?? typeName(status)

const DONE_STATUS: Record<string, string> = {
  closed: 'Closed',
  cancelled: 'Taken back by the citizen',
  cancelled_false_report: 'Marked not real',
  rejected: 'Marked not real',
  merged_as_duplicate: 'Joined with another report',
}

export const doneStatus = (status: string) => DONE_STATUS[status] ?? typeName(status)

const REPORT_STATUS: Record<string, string> = {
  new: 'Report received',
  awaiting_verify: 'Being checked',
  verified: 'Confirmed real',
  assigned: 'Team sent',
  acknowledged: 'Team said yes',
  en_route: 'Team on the way',
  on_scene: 'Team at the scene',
  resolved: 'Team finished',
  reopened: 'Opened again',
}

export const reportStatus = (status: string) => REPORT_STATUS[status] ?? doneStatus(status)

/** "Barangay II, Daet" */
export const placeLine = (at: { barangay: string; town: string }) =>
  [at.barangay, at.town].filter(Boolean).join(', ') || 'Place not known'

/** "+639171234567" the way people here write and read it out: "0917 123 4567" */
export function phoneNumber(phone: string): string {
  const mobile = /^\+63(9\d{2})(\d{3})(\d{4})$/.exec(phone)
  return mobile ? `0${mobile.slice(1).join(' ')}` : phone
}

export function clock(at: number): string {
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(at)
}

export function ago(since: number, now: number): string {
  if (!since) return 'time not known'
  const minutes = Math.max(0, Math.floor((now - since) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${String(minutes)} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${String(hours)} hr ago`
  const days = Math.floor(hours / 24)
  return `${String(days)} day${days === 1 ? '' : 's'} ago`
}

/** "4:05", counting down. */
export function countdown(until: number, now: number): string {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`
}

export function distance(km: number): string {
  if (km < 0.1) return 'under 100 m'
  return km < 1 ? `${String(Math.round(km * 10) * 100)} m` : `${km.toFixed(1)} km`
}

export const count = (n: number, one: string, many = `${one}s`) =>
  `${String(n)} ${n === 1 ? one : many}`

/** "2 people trapped", the line an operator must never miss. */
export function peopleAtRisk(life: DispatchLifeSafety | undefined): string | null {
  if (!life) return null
  const who = life.peopleNeedingHelp ? count(life.peopleNeedingHelp, 'person', 'people') : 'People'
  if (life.trapped && life.injured) return `${who} trapped and hurt`
  if (life.trapped) return `${who} trapped`
  if (life.injured) return `${who} hurt`
  return life.peopleNeedingHelp ? `${who} need help` : null
}

export function rescueDetails(life: DispatchLifeSafety | undefined): string[] {
  if (!life) return []
  return [
    ...(life.vulnerableGroups ?? []).map((group) => VULNERABLE_GROUP_LABELS[group]),
    ...(life.peoplePosition ? [PEOPLE_POSITION_LABELS[life.peoplePosition]] : []),
    ...(life.reporterOnScene ? ['Caller is there'] : []),
    ...(life.urgencyReason ? [`“${life.urgencyReason}”`] : []),
  ]
}

// The server's own wording is written for developers.
const FAILURES: [RegExp, string][] = [
  [/already on this incident/i, 'This person is already on this incident.'],
  [/already asked/i, 'This agency was already asked. Wait for their answer.'],
  [/already notified/i, 'This person was already asked. Choose someone else.'],
  [/not available|off.?shift|not active/i, 'This person just went off duty. Choose someone else.'],
  [/ran out of time|expired/i, 'This request ran out of time. The town has to ask again.'],
  [/not one of yours|not your|not in your|not for your/i, 'This is outside your area.'],
  [/already exists|phone/i, 'This phone number already belongs to an account.'],
  [
    /cannot (advance|dispatch|cancel|escalate)|only valid|is already/i,
    'Someone else just changed this. Check it again.',
  ],
  [
    /network|offline|unavailable|deadline|failed to fetch/i,
    'The connection was lost. Look if it went through, then try again.',
  ],
  [/rate|resource.?exhausted/i, 'Too many at once. Wait a minute and try again.'],
]

export function failure(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  const known = FAILURES.find(([pattern]) => pattern.test(message))
  return known?.[1] ?? 'It did not work. Nothing was changed. Try again.'
}
