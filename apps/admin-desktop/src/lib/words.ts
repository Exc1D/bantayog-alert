import {
  PEOPLE_POSITION_LABELS,
  VULNERABLE_GROUP_LABELS,
  type DispatchLifeSafety,
} from '@bantayog/shared-validators'
import { isLostTeam, type Trouble } from './troubles'
import { isLate, isWorking, type Team } from './incidents'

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
  cancelled: 'Stopped',
  superseded: 'Replaced',
}

export const teamStatus = (status: string) => TEAM_STATUS[status] ?? typeName(status)

/** Where a team stands now. After its time is up, "waiting" would be untrue. */
export const teamNow = (team: Pick<Team, 'status' | 'answerBy' | 'wentSilent'>, now: number) =>
  isLate(team, now) || team.wentSilent ? 'Did not answer' : teamStatus(team.status)

/** How to call people and agencies. */
export interface Names {
  team: (team: Pick<Team, 'responderUid' | 'agencyId' | 'person'>) => string
  agency: (id: string) => string
}

/** "Carlo is on the way" */
export function teamSentence(team: Team, names: Names): string {
  const now = { en_route: 'is on the way', on_scene: 'is at the scene' }[team.status]
  return `${names.team(team)} ${now ?? 'said yes'}`
}

/** One thing that went wrong, in a sentence that names who. */
export function troubleText({ kind, team, request }: Trouble, names: Names): string {
  const who = team ? names.team(team) : request ? names.agency(request.agencyId) : ''
  return {
    sos: `${team?.sosByUid ? names.team({ ...team, responderUid: team.sosByUid }) : who} pressed SOS`,
    backup: `${who} asks for backup`,
    silent: `${who} did not answer`,
    said_no: `${who} said no`,
    could_not_finish: `${who} could not finish`,
    agency_no: `${who} said no`,
    agency_silent: `${who} did not answer`,
    no_team: 'Nobody has been sent',
  }[kind]
}

/** The line at the top of an incident in trouble: "1 of 2 teams could not go". */
export function headline(troubles: Trouble[], teams: Team[], names: Names): string | null {
  const [worst] = troubles
  if (!worst) return null
  const lost = troubles.filter(isLostTeam)
  const lostIds = lost.map(({ team }) => team?.dispatchId)
  const going = teams.filter((one) => isWorking(one) && !lostIds.includes(one.dispatchId)).length
  if (!isLostTeam(worst) || lost.length + going < 2) return troubleText(worst, names)
  return going === 0
    ? `${String(lost.length)} teams could not go`
    : `${String(lost.length)} of ${String(lost.length + going)} teams could not go`
}

/** What to do about it: "Carlo said no. Send someone else". */
export function helpTitle(troubles: Trouble[], teams: Team[], names: Names): string {
  const kind = troubles[0]?.kind
  const what = kind === 'sos' || kind === 'backup' ? 'Send help' : 'Send someone else'
  return `${headline(troubles, teams, names) ?? ''}. ${what}`
}

const DONE_STATUS: Record<string, string> = {
  closed: 'Closed',
  cancelled: 'Taken back by the citizen',
  cancelled_false_report: 'Marked not real',
  rejected: 'Marked not real',
  merged_as_duplicate: 'Joined with another report',
}

export const doneStatus = (status: string) => DONE_STATUS[status] ?? typeName(status)

export const DANGER = { high: 'High danger', medium: 'Medium danger', low: 'Low danger' }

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

/**
 * "People trapped. 2 need help", the line an operator must never miss. The
 * caller counts who needs help, not who is hurt, so the two stay apart.
 */
export function peopleAtRisk(life: DispatchLifeSafety | undefined): string | null {
  if (!life) return null
  const { trapped, injured, peopleNeedingHelp: n } = life
  const how = [trapped && 'trapped', injured && 'hurt'].filter(Boolean).join(' and ')
  if (!how) return n ? `${count(n, 'person needs', 'people need')} help` : null
  return `People ${how}` + (n ? `. ${String(n)} ${n === 1 ? 'needs' : 'need'} help` : '')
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
  [
    /status (new|awaiting_verify)|on a (new|awaiting_verify) report/i,
    'The town has not checked this report yet. Call them.',
  ],
  [/already notified/i, 'This person was already asked. Choose someone else.'],
  [/not available|off.?shift|not active/i, 'This person just went off duty. Choose someone else.'],
  [/ran out of time|expired/i, 'This request ran out of time. The town has to ask again.'],
  [/not one of yours|not your|not in your|not for your/i, 'This is outside your area.'],
  [/already exists|phone/i, 'This phone number already belongs to an account.'],
  [
    /cannot (advance|dispatch|cancel|escalate)|only valid|is already/i,
    'Someone else just changed this. Check it again.',
  ],
  [/rate|resource.?exhausted/i, 'Too many at once. Wait a minute and try again.'],
]

/**
 * The answer never arrived, so nobody here can say whether it was done. A lost
 * connection reaches us as "internal", the same as a crash on the server.
 */
export function isUnknown(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code
  return ['functions/unavailable', 'functions/deadline-exceeded', 'functions/internal'].includes(
    String(code),
  )
}

export function failure(err: unknown): string {
  if (isUnknown(err)) {
    return 'The connection was lost. We do not know if this was done. Look before you try again.'
  }
  const message = err instanceof Error ? err.message : String(err)
  const known = FAILURES.find(([pattern]) => pattern.test(message))
  return known?.[1] ?? 'It did not work. Nothing was changed. Try again.'
}
