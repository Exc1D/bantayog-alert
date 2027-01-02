import {
  PEOPLE_POSITION_LABELS,
  PROVINCE_NEEDS,
  VULNERABLE_GROUP_LABELS,
  type DispatchLifeSafety,
  type ProvinceNeed,
  type TeamNews,
} from '@bantayog/shared-validators'
import { isAfterEnd, type Trouble, type TroubleKind } from './troubles'
import { isLate, isWaitingForAnswer, type Team } from './incidents'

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

/** For the server they are still at the scene, which is the old place. */
export const isGoingAgain = ({ status, toNewPlace }: Pick<Team, 'status' | 'toNewPlace'>) =>
  status === 'on_scene' && toNewPlace === true

/** Where a team stands now. After its time is up, "waiting" would be untrue. */
export function teamNow(
  team: Pick<Team, 'status' | 'answerBy' | 'wentSilent' | 'unheard' | 'toNewPlace'>,
  now: number,
): string {
  if (isLate(team, now) && team.unheard) return ANSWER_UNKNOWN
  if (isLate(team, now) || team.wentSilent) return 'Did not answer'
  return isGoingAgain(team) ? 'On the way to the new place' : teamStatus(team.status)
}

/** The time is over, and without a line nobody here can see an answer. */
export const ANSWER_UNKNOWN = 'Answer not known'
const notHeard = (who: string) => `We do not know if ${who} answered. Call them`

/** How to call people and agencies. */
export interface Names {
  team: (team: Pick<Team, 'responderUid' | 'agencyId' | 'person'>) => string
  agency: (id: string) => string
}

/** "Carlo is on the way" */
export function teamSentence(team: Team, names: Names): string {
  if (isWaitingForAnswer(team)) return `${names.team(team)} has not answered yet`
  const now = isGoingAgain(team)
    ? 'is on the way to the new place'
    : { en_route: 'is on the way', on_scene: 'is at the scene' }[team.status]
  return `${names.team(team)} ${now ?? 'said yes'}`
}

const LOST = {
  silent: 'did not answer',
  said_no: 'said no',
  could_not_finish: 'could not finish',
}

const NEWS: Record<Exclude<TeamNews, 'trapped' | 'hurt'>, string> = {
  taken_out: 'A report of people in danger was taken out',
  people: 'We know more about the people there',
  place: 'The place has changed',
  unsure: 'The pin may be wrong',
  landmark: 'We know more about the place',
}

/** What a team that is going does not know yet: "People are trapped now. The place has changed" */
export function newsText(what: TeamNews[]): string {
  const how = [what.includes('trapped') && 'trapped', what.includes('hurt') && 'hurt']
    .filter(Boolean)
    .join(' and ')
  // The new words are shown beside it. More words do not make a doubtful pin better.
  const isDoubtful = what.includes('unsure')
  const rest = what.flatMap((one) =>
    one === 'trapped' || one === 'hurt' || (one === 'landmark' && isDoubtful) ? [] : NEWS[one],
  )
  return [...(how ? [`People are ${how} now`] : []), ...rest].join('. ')
}

/** On a list there is room for the worst of it only: "people are trapped now" */
function worstNews(what: TeamNews[]): string {
  const people = what.filter((one) => one === 'trapped' || one === 'hurt')
  const news = newsText(people.length > 0 ? people : what.slice(0, 1))
  return news.charAt(0).toLowerCase() + news.slice(1)
}

/** One call for everyone who needs the same news: "Tell Ana and Ben: people are trapped now" */
function tellText(troubles: Trouble[], names: Names): string[] {
  const calls = new Map<string, string[]>()
  for (const { kind, team } of troubles) {
    if (kind !== 'tell' || !team) continue
    const news = worstNews(team.tell?.what ?? [])
    calls.set(news, [...(calls.get(news) ?? []), names.team(team)])
  }
  return [...calls].map(([news, who]) => `Tell ${listOf(who)}: ${news}`)
}

/** Nobody answered in time, or the answer could not reach us. */
const isUnheard = ({ kind, team, request }: Trouble) =>
  (kind === 'silent' && team?.unheard !== undefined) ||
  (kind === 'agency_silent' && request?.unheard !== undefined)

/** All that nobody has reacted to: “We cannot find the place”, “It is worse here” */
export const wordsOf = (team?: Pick<Team, 'told'>) =>
  (team?.told?.words ?? []).map((words) => `“${words}”`).join(', ')

/** "Carlo Nieva needs: Ambulance" */
const needs = (who: string, what = '') =>
  what ? `${who} needs: ${what.replace(/[.!\s]+$/, '')}` : `${who} needs more help`

/** One thing that went wrong, in a sentence that names who. */
/** The town has to look elsewhere, and should not wait for it. */
export const provinceNo = (need: ProvinceNeed | undefined) =>
  need && need !== 'other'
    ? `The province cannot send ${PROVINCE_NEEDS[need]}`
    : 'The province cannot help'

export function troubleText(trouble: Trouble, names: Names): string {
  const { kind, team, request, isNotSolved, need } = trouble
  const who = team ? names.team(team) : request ? names.agency(request.agencyId) : ''
  if (isUnheard(trouble)) return notHeard(who)
  return {
    sos: `${team?.sosByUid ? names.team({ ...team, responderUid: team.sosByUid }) : who} pressed SOS`,
    town_asks: `The town asks for ${need ? PROVINCE_NEEDS[need] : 'help'}`,
    town_done: `The town does not need ${need ? PROVINCE_NEEDS[need] : 'help'} any more`,
    province_no: provinceNo(need),
    province_silent: 'The province has not answered',
    backup: needs(who, team?.backupReason),
    late_word: `${who} told us: ${wordsOf(team)}`,
    told: `${who} told us: ${wordsOf(team)}`,
    tell: `Tell ${who}: ${worstNews(team?.tell?.what ?? [])}`,
    silent: `${who} ${LOST.silent}`,
    said_no: `${who} ${LOST.said_no}`,
    could_not_finish: `${who} ${LOST.could_not_finish}`,
    agency_no: `${who} said no`,
    agency_silent: `${who} did not answer`,
    no_team: 'Nobody has been sent',
    citizen: isNotSolved ? 'The citizen says it is not solved' : 'The citizen wrote to you',
  }[kind]
}

const MOST_NAMES = 3

/** "Ana, Ben and Carlo" */
function listOf(names: string[]): string {
  if (names.length > MOST_NAMES) return `${String(names.length)} people`
  return names.join(', ').replace(/, ([^,]*)$/, ' and $1')
}

/**
 * The line at the top of an incident in trouble. Says of each person what
 * happened: someone who did not answer may still pick up the phone, someone who
 * said no will not. "Ana and Ben did not answer. Carlo said no". One problem
 * never hides another: whoever reads only the list must know them all.
 */
export function headline(troubles: Trouble[], names: Names): string | null {
  const lost = (['could_not_finish', 'said_no', 'silent'] as const).flatMap((what) => {
    const who = troubles
      .filter((one) => !isUnheard(one))
      .flatMap(({ kind, team }) => (kind === what && team ? [names.team(team)] : []))
    return who.length > 0 ? [`${listOf(who)} ${LOST[what]}`] : []
  })
  const unheard = troubles.filter(isUnheard).flatMap(({ team }) => (team ? [names.team(team)] : []))
  const said = (kinds: TroubleKind[]) =>
    troubles.filter(({ kind }) => kinds.includes(kind)).map((one) => troubleText(one, names))
  const all = [
    ...said(['sos', 'town_asks', 'town_done', 'backup', 'late_word', 'told']),
    ...lost,
    ...(unheard.length > 0 ? [notHeard(listOf(unheard))] : []),
    ...tellText(troubles, names),
    ...said(['agency_no', 'agency_silent', 'province_no', 'province_silent', 'no_team', 'citizen']),
  ]
  return all.length > 0 ? all.join('. ') : null
}

/** What to do about it: "Carlo said no. Send someone else". */
export function helpTitle(troubles: Trouble[], names: Names): string {
  // Someone may be on the way already. First find out.
  if (troubles.every(isUnheard)) return headline(troubles, names) ?? ''
  const kind = troubles[0]?.kind
  const what = kind === 'sos' || (kind && isAfterEnd(kind)) ? 'Send help' : 'Send someone else'
  return `${headline(troubles, names) ?? ''}. ${what}`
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

/** "Barangay II, Daet". Reports sent by GPS have no barangay: "Near the Shell station, Daet". */
export function placeLine({
  barangay,
  landmark,
  town,
}: {
  barangay: string
  landmark?: string | undefined
  town: string
}) {
  const spot = barangay || (landmark ? `Near ${landmark}` : '')
  return [spot, town].filter(Boolean).join(', ') || 'Place not known'
}

/** The same in the middle of a sentence: "at Bagasbas, Daet", "near the Shell station, Daet" */
export const whereLine = (place: Parameters<typeof placeLine>[0]) =>
  place.barangay || !place.landmark
    ? `at ${placeLine(place)}`
    : placeLine(place).replace(/^Near/, 'near')

/** Why the pin cannot be trusted, in the words of whoever has to decide. */
export const PLACE_DOUBT = {
  caller: 'The caller is not with them. The pin shows where the caller is.',
  town: 'Nobody showed the place on the map. The pin is only the middle of the town.',
  disputed: 'The callers mean different places, and we do not know yet who is right.',
}

/** "2:41 PM", for something that happened just now. */
export const clockTime = (at: number) =>
  new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' }).format(at)

/** "Fri, Jan 8, 2:41 PM", for something that is still to come. */
export const clockDay = (at: number) =>
  new Intl.DateTimeFormat('en-PH', {
    ...{ weekday: 'short', month: 'short', day: 'numeric' },
    ...{ hour: 'numeric', minute: '2-digit' },
  }).format(at)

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

const CHANGED = 'Someone else just changed this. Check it again.'

// The server's own wording is written for developers.
const FAILURES: [RegExp, string][] = [
  [/already on this incident/i, 'This person is already on this incident.'],
  [/already asked/i, 'This agency was already asked. Wait for their answer.'],
  [
    /status (new|awaiting_verify)|on a (new|awaiting_verify) report/i,
    'The town has not checked this report yet. Call them.',
  ],
  [/already notified/i, 'This person was already asked. Choose someone else.'],
  [/more news for this team/i, 'There is more news for them. Read it first.'],
  [/place was changed again/i, 'The place was changed again after that. Look at it first.'],
  [/no longer on this job/i, 'They are no longer on this job.'],
  [/on a job now/i, 'They are on a job now. Do this on that incident.'],
  [
    /call may be saved/i,
    'The connection was lost. Press Save again. It will not be written down twice.',
  ],
  [
    /not available|off.?shift|not active|not on duty/i,
    'This person just went off duty. Choose someone else.',
  ],
  [/already withdrawn|request is withdrawn/i, 'The town took this request back.'],
  [/ran out of time|expired/i, 'This request ran out of time. The town has to ask again.'],
  [/not one of yours|not your|not in your|not for your/i, 'This is outside your area.'],
  [/email already has/i, 'This email already belongs to an account. Use another one.'],
  [/invalid email/i, 'This is not a whole email address.'],
  [/agency is already there/i, 'This agency is already there. Look in the list.'],
  [/agency not found/i, 'This agency is not in the list any more.'],
  [/your own account/i, 'You cannot do this to your own account. Ask another provincial admin.'],
  [/mfa_required/i, 'This needs a sign-in code. Press “Set it up” at the top of the page.'],
  [/cannot (advance|dispatch|cancel|escalate)|only valid|is already/i, CHANGED],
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

/** The server says how long. "A minute" was not true, and people tried again in vain. */
function tooMany(err: unknown): string | null {
  const { code, details } = err as {
    code?: unknown
    details?: { retryAfterSeconds?: unknown } | null
  }
  const seconds = details?.retryAfterSeconds
  if (code !== 'functions/resource-exhausted' || typeof seconds !== 'number') return null
  const minutes = Math.ceil(seconds / 60)
  const wait = minutes > 1 ? `${String(minutes)} minutes` : `${String(seconds)} seconds`
  return `Too many at once. Nothing was done. Try again in ${wait}.`
}

export function failure(err: unknown): string {
  if (isUnknown(err)) {
    return 'The connection was lost. We do not know if this was done. Look before you try again.'
  }
  const wait = err instanceof Error && tooMany(err)
  if (wait) return wait
  const message = err instanceof Error ? err.message : String(err)
  const known = FAILURES.find(([pattern]) => pattern.test(message))
  if (known) return known[1]
  // The server only refuses this way when things are not as this page showed them.
  return (err as { code?: unknown } | null)?.code === 'functions/failed-precondition'
    ? CHANGED
    : 'It did not work. Nothing was changed. Try again.'
}

/** "Ana Cruz, Ben Reyes" */
export const namesOf = (people: { name: string }[]) => people.map(({ name }) => name).join(', ')
