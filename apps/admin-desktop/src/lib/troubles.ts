import type { ProvinceAsk, ProvinceNeed } from '@bantayog/shared-validators'
import {
  fellThrough,
  isLate,
  isLifeAtRisk,
  isWorking,
  requestState,
  stageOf,
  type HelpRequest,
  type Incident,
  type Stage,
  type Team,
} from './incidents'

/**
 * What has gone wrong with an incident and still needs a person to decide.
 * Trouble stays until someone acts on it: sends another team, asks an agency,
 * or says that nobody else is needed. It never goes away by itself.
 */

export type TroubleKind =
  | 'sos'
  | 'town_asks'
  | 'town_done'
  | 'backup'
  | 'late_word'
  | 'told'
  | 'tell'
  | 'silent'
  | 'said_no'
  | 'could_not_finish'
  | 'agency_no'
  | 'agency_silent'
  | 'province_no'
  | 'province_silent'
  | 'no_team'
  | 'citizen'

export interface Trouble {
  kind: TroubleKind
  /** When it went wrong. */
  at: number
  team?: Team
  request?: HelpRequest
  /** The citizen says so about an incident that is finished. */
  isNotSolved?: boolean
  /** What the town asks the province for. */
  need?: ProvinceNeed
}

/** Everything that was done about one incident. */
export interface Around {
  teams: Team[]
  requests: HelpRequest[]
  /** Teams with an SOS nobody has answered, even if the team is long gone. */
  sos: Team[]
}

type Group = 'act' | Exclude<Stage, 'done'>

export const GROUPS: { id: Group; title: string; hint: string }[] = [
  { id: 'act', title: 'Act now', hint: 'Decide what happens next.' },
  { id: 'check', title: 'Needs checking', hint: 'New reports. Is it real?' },
  { id: 'send', title: 'Needs a team', hint: 'Real, but nobody is on it yet.' },
  { id: 'moving', title: 'Team sent', hint: 'Someone was sent.' },
  { id: 'close', title: 'Ready to close', hint: 'The team says it is finished.' },
]

const MINUTE = 60_000

/** How long an incident may wait for its next step. */
function patience(incident: Incident): number {
  return isLifeAtRisk(incident)
    ? 3 * MINUTE
    : { high: 5, medium: 15, low: 60 }[incident.severity] * MINUTE
}

const isUrgent = (incident: Incident) => isLifeAtRisk(incident) || incident.severity === 'high'

/** An agency may still send someone, or has someone on the way. */
function isHoping(request: HelpRequest, { teams }: Around, now: number): boolean {
  const state = requestState(request, now)
  const going = teams.some((team) => team.agencyId === request.agencyId && isWorking(team))
  return state === 'pending' || (state === 'accepted' && going)
}

/** Someone was sent, or an agency was asked, after it went wrong. */
function actedSince(at: number, around: Around, now: number): boolean {
  return (
    around.teams.some((team) => team.sentAt > at) ||
    around.requests.some((one) => one.createdAt > at && isHoping(one, around, now))
  )
}

/** Without signal a call for help can get here together with "done", or after it. */
const JUST_BEFORE = 10 * MINUTE
/** The office ended it, and knew what they had asked for. */
const STOPPED = ['cancelled', 'superseded']

/** The server has the same rule for agencies: `helpAskedAt` in moved-on.ts. */
function needsHelp(team: Team): team is Team & Required<Pick<Team, 'backupAt'>> {
  if (team.backupAt === undefined) return false
  const since = STOPPED.includes(team.status) ? team.changedAt : team.changedAt - JUST_BEFORE
  return isWorking(team) || team.backupAt > since
}

/** They were there without signal while the job ended. What came before the end is over with it. */
const hasLateWord = (team: Team): team is Team & Required<Pick<Team, 'told'>> =>
  team.told !== undefined && !isWorking(team) && team.told.at > team.changedAt

function whatWentWrong(team: Team, now: number): Trouble[] {
  if (team.status === 'declined') return [{ kind: 'said_no', at: team.changedAt, team }]
  if (team.status === 'unable_to_complete') {
    const gone: Trouble = { kind: 'could_not_finish', at: team.changedAt, team }
    // They left, and the people there still need what they had asked for.
    return team.backupAt === undefined
      ? [gone]
      : [gone, { kind: 'backup', at: team.backupAt, team }]
  }
  if (isLate(team, now) || fellThrough(team)) return [{ kind: 'silent', at: team.answerBy, team }]
  if (needsHelp(team)) return [{ kind: 'backup', at: team.backupAt, team }]
  return hasLateWord(team) ? [{ kind: 'late_word', at: team.told.at, team }] : []
}

function howTheyAnswered(request: HelpRequest, now: number): Trouble | null {
  const state = requestState(request, now)
  if (state === 'declined') {
    return { kind: 'agency_no', at: request.answeredAt ?? request.createdAt, request }
  }
  return state === 'expired' ? { kind: 'agency_silent', at: request.expiresAt, request } : null
}

/** Teams that are going and do not know yet what has changed. */
export const teamsToTell = (teams: Team[], now: number) =>
  teams.filter(
    (team): team is Team & Required<Pick<Team, 'tell'>> =>
      team.tell !== undefined && isWorking(team) && !isLate(team, now),
  )

/** Teams that are going, and told us something that nobody has reacted to. */
export const teamsThatTold = (teams: Team[]) =>
  teams.filter(
    (team): team is Team & Required<Pick<Team, 'told'>> =>
      team.told !== undefined && isWorking(team),
  )

const WORST_FIRST: TroubleKind[] = [
  'sos',
  'town_asks',
  'town_done',
  'backup',
  'late_word',
  'could_not_finish',
  'said_no',
  'silent',
  'told',
  'tell',
  'agency_no',
  'agency_silent',
  'province_no',
  'province_silent',
  'no_team',
  'citizen',
]

/** What went wrong with the teams and agencies on one incident, worst first. */
export function troublesWith(around: Around, now: number): Trouble[] {
  const isOver = (team: Team) => STOPPED.includes(team.status) && !hasLateWord(team)
  const teams = around.teams.filter((team) => !isOver(team) || needsHelp(team))
  const since = { ...around, teams }
  return (
    [
      ...teams.flatMap((team) => whatWentWrong(team, now)),
      ...around.requests.map((request) => howTheyAnswered(request, now)),
    ]
      .filter((trouble) => trouble !== null)
      .filter(({ at, team, request }) => {
        const handledAt = (team ?? request)?.handledAt ?? 0
        return handledAt < at && !actedSince(at, since, now)
      })
      // Sending someone else does not tell the first team anything.
      .concat(teamsToTell(teams, now).map((team) => ({ kind: 'tell', at: team.tell.at, team })))
      .concat(teamsThatTold(teams).map((team) => ({ kind: 'told', at: team.told.at, team })))
      .concat(around.sos.map((team) => ({ kind: 'sos', at: team.sosAt ?? 0, team })))
      .sort((a, b) => WORST_FIRST.indexOf(a.kind) - WORST_FIRST.indexOf(b.kind) || a.at - b.at)
  )
}

/** What can get here when the job is over already, and still counts. */
export const isAfterEnd = (kind: TroubleKind) => kind === 'backup' || kind === 'late_word'

export interface Look {
  stage: Stage
  group: Group
  troubles: Trouble[]
  /** Nobody has checked this report, and it has waited too long. */
  overdue: boolean
}

/** After this the town should not wait for a tap any longer. */
const PROVINCE_PATIENCE = 5 * MINUTE
export const isProvinceSilent = ({ at, answer, withdrawnAt }: ProvinceAsk, now: number) =>
  !answer && !withdrawnAt && now - at >= PROVINCE_PATIENCE

/** The province has to answer the town, and to stop what the town needs no more. */
function forProvince({ need, at, answer, withdrawnAt }: ProvinceAsk): Trouble[] {
  if (withdrawnAt) return [{ kind: 'town_done', at: withdrawnAt, need }]
  return answer ? [] : [{ kind: 'town_asks', at, need }]
}

/** The town has to know when nothing will come. */
function forTown(ask: ProvinceAsk, now: number): Trouble[] {
  const { need, at, answer, answeredAt = at } = ask
  if (answer === 'cannot') return [{ kind: 'province_no', at: answeredAt, need }]
  return isProvinceSilent(ask, now) ? [{ kind: 'province_silent', at, need }] : []
}

const aboutProvince = ({ provinceAsks = [], isAskedOfUs }: Incident, now: number): Trouble[] =>
  provinceAsks
    .flatMap((ask) => (isAskedOfUs ? forProvince(ask) : forTown(ask, now)))
    .sort((a, b) => WORST_FIRST.indexOf(a.kind) - WORST_FIRST.indexOf(b.kind) || a.at - b.at)

/** Everything the screens need to know about where an incident stands. */
export function lookAt(incident: Incident, around: Around, now: number): Look {
  const stage = stageOf(incident, around.teams)
  const isOpen = stage === 'send' || stage === 'moving'
  const troubles = troublesWith(around, now).filter(
    ({ kind, at }) =>
      kind === 'sos' ||
      isOpen ||
      (isAfterEnd(kind) && (stage === 'close' || at > incident.changedAt)),
  )
  const waited = now - incident.changedAt
  const alone = stage === 'send' && !around.requests.some((one) => isHoping(one, around, now))
  if (alone && troubles.length === 0 && (isLifeAtRisk(incident) || waited >= patience(incident))) {
    troubles.push({ kind: 'no_team', at: incident.changedAt })
  }
  const isGoingOn = stage !== 'close' && stage !== 'done'
  const ofProvince = isGoingOn ? aboutProvince(incident, now) : []
  // Nothing comes before a responder who pressed SOS.
  troubles.splice(troubles.filter(({ kind }) => kind === 'sos').length, 0, ...ofProvince)
  if (incident.citizen) {
    const { since: at, ...says } = incident.citizen
    troubles.push({ kind: 'citizen', at, ...says })
  }
  return {
    stage,
    troubles,
    group: troubles.length > 0 ? 'act' : stage === 'done' ? 'close' : stage,
    overdue: stage === 'check' && waited >= patience(incident),
  }
}

/** Everything the teams ask for, each thing once. */
export const needsIn = (troubles: Trouble[]): string[] => [
  ...new Set(
    troubles.filter(({ kind }) => kind === 'backup').map(({ team }) => team?.backupReason ?? ''),
  ),
]

/**
 * What the teams ask for, if anything. Empty when they ask for different things:
 * then no one choice is right.
 */
export function needOf(troubles: Trouble[]): string | undefined {
  const needs = needsIn(troubles)
  return needs.length > 1 ? '' : needs[0]
}

/** Has its own box: it is solved by a call or an answer, not by sending someone. */
export const isNews = ({ kind }: Trouble) =>
  ['town_asks', 'town_done', 'province_no', 'province_silent', 'tell', 'told', 'citizen'].includes(
    kind,
  )

export const isSos = ({ troubles }: Pick<Look, 'troubles'>) => troubles[0]?.kind === 'sos'

/** For the province: somebody of ours in danger, and then what a town asks for. */
export function turnOf(troubles: Trouble[]): number {
  const kinds = troubles.map(({ kind }) => kind)
  if (kinds.includes('sos')) return 2
  return kinds.includes('town_asks') || kinds.includes('town_done') ? 1 : 0
}

const isLostTeam = ({ kind }: Trouble) =>
  kind === 'silent' || kind === 'said_no' || kind === 'could_not_finish'

/**
 * Everyone who could not go and whose place nobody took over by name. Also after
 * someone else was sent: a person who went silent is never shown as still coming.
 */
export const lostTeams = (teams: Team[], now: number): Trouble[] =>
  teams
    .filter((team) => !team.replacedBy)
    .flatMap((team) => whatWentWrong(team, now))
    .filter(isLostTeam)

// The town answers first. The province hears about it when the town has not.
const PROVINCE_GRACE = 5 * MINUTE

/** An office that reported in this recently has someone at the desk. */
export const AT_DESK_MS = 12 * MINUTE

/** Who is looking, and what they know about the towns' offices. */
export interface Watch {
  level: 'town' | 'province'
  now: number
  /** When each town's office last had this app open. Undefined until it is known. */
  townsSeen?: Record<string, number> | undefined
  /** The line is gone, so nothing that is still missing will come. */
  lost?: boolean
}

/** False only when it is known that nobody is there. */
const isTownThere = (townId: string, { now, townsSeen }: Watch) =>
  !townsSeen || now - (townsSeen[townId] ?? 0) < AT_DESK_MS

/** The town gets time to decide, unless nobody is there or lives are at risk. */
function graceOf(incident: Incident, watch: Watch): number {
  const mayBeAtRisk = isLifeAtRisk(incident) || (incident.partial && watch.lost)
  return mayBeAtRisk || !isTownThere(incident.townId, watch) ? 0 : PROVINCE_GRACE
}

export const troubleKey = (incidentId: string, { kind, at }: Trouble) =>
  `${incidentId}:${kind}:${String(at)}`

/**
 * What this level is told about. The province hears at once about an SOS and
 * about the people it sent itself, because the town may not know about them.
 */
export const isForLevel = (trouble: Trouble, incident: Incident, watch: Watch) =>
  watch.level === 'town' ||
  trouble.kind === 'sos' ||
  trouble.kind === 'town_asks' ||
  trouble.kind === 'town_done' ||
  trouble.team?.sentByProvince === true ||
  trouble.at + graceOf(incident, watch) <= watch.now

/** Whoever joined the reports or moved the pin is on the phone already. */
const CALL_FIRST = 2 * MINUTE

export const isRinging = (trouble: Trouble, now: number) =>
  trouble.kind !== 'tell' || now - trouble.at >= CALL_FIRST

/**
 * What rings for this incident. Each reason has its own key, so opening an
 * incident does not silence the next thing that goes wrong with it.
 */
export function alarmKeys(incident: Incident, look: Look, watch: Watch): string[] {
  const urgent = isUrgent(incident)
  const keys = look.troubles
    .filter((trouble) => trouble.kind !== 'no_team' || urgent)
    .filter((trouble) => isRinging(trouble, watch.now))
    .filter((trouble) => isForLevel(trouble, incident, watch))
    .map((trouble) => troubleKey(incident.id, trouble))
  if (look.stage !== 'check' || !urgent) return keys
  if (watch.level === 'town') keys.push(incident.id)
  const late =
    watch.now - incident.changedAt - (watch.level === 'town' ? 0 : graceOf(incident, watch))
  if (late >= patience(incident)) keys.push(`${incident.id}:unchecked`)
  return keys
}
