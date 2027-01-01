import {
  isLifeAtRisk,
  isWorking,
  requestState,
  type HelpRequest,
  type Incident,
  type Team,
  type What,
} from './incidents'
import { townName } from './scope'
import { isNews, troublesWith, type Around, type Trouble, type TroubleKind } from './troubles'

type About = What & Pick<Incident, 'id' | 'townId' | 'lifeSafety'>

/** One incident as an agency sees it: a town's request, its own team, or both. */
export interface Case extends About {
  group: 'answer' | 'moving' | 'past'
  /** What went wrong with our own people, or they do not know yet. */
  troubles: Trouble[]
  request?: HelpRequest
  teams: Team[]
  at: number
}

const DAY = 24 * 60 * 60_000

const lifeSafetyIn = (request: HelpRequest | undefined, teams: Team[]) =>
  request?.incident?.lifeSafety ?? teams.find((team) => team.lifeSafety)?.lifeSafety

/** The request says more than a team's own copy, but there may be only a team. */
function about(id: string, request: HelpRequest | undefined, teams: Team[]): About {
  const own = teams.find((team) => team.incident)?.incident
  const townId = (request ?? teams[0])?.townId ?? ''
  const lifeSafety = lifeSafetyIn(request, teams)
  const unknown: What = { type: 'other', severity: 'medium', town: townName(townId), barangay: '' }
  return {
    ...(request?.incident ?? own ?? unknown),
    ...{ id, townId },
    ...(lifeSafety && { lifeSafety }),
  }
}

/** Only the town can open a finished incident again, or a job that it called off. */
const isForTown = (kind: TroubleKind, team?: Team) =>
  kind === 'late_word' || (kind === 'backup' && team?.status === 'resolved')

/**
 * What an agency has to act on: its own people who could not go, whoever sent
 * them. It ends when somebody else was sent, which only the server can tell an
 * agency, or when the agency said that it has nobody else.
 */
export function ownTroubles({ teams, requests, sos }: Around, now: number): Trouble[] {
  const [request] = requests
  const saidNoAt = request?.status === 'declined' ? (request.answeredAt ?? 0) : 0
  return troublesWith({ teams, sos, requests: [] }, now).filter(
    ({ kind, at, team }) =>
      kind === 'sos' ||
      kind === 'tell' ||
      kind === 'told' ||
      (!isForTown(kind, team) &&
        // The town keeps an old problem on its own list. An agency has moved on.
        Math.max(team?.movedOnAt ?? 0, saidNoAt) < at &&
        now - at < DAY),
  )
}

/** What sending someone else solves. News for a team needs only a call. */
export const needsSomeone = ({ troubles }: Pick<Case, 'troubles'>) =>
  troubles.filter((trouble) => !isNews(trouble))

const idleGroup = (teams: Team[]) => (teams.some(isWorking) ? 'moving' : 'past')

function toCase(id: string, around: Around, now: number): Case {
  const { teams, requests } = around
  // Requests arrive newest first; an older one for the same incident is history.
  const request = requests[0]
  const state = request && requestState(request, now)
  const troubles = ownTroubles(around, now)
  const isTheirTurn = state === 'pending' || troubles.length > 0
  return {
    ...about(id, request, teams),
    group: isTheirTurn ? 'answer' : idleGroup(teams),
    troubles,
    teams,
    at: request?.createdAt ?? teams[0]?.sentAt ?? 0,
    ...(request && { request }),
  }
}

/** Our own person in danger, then people trapped or hurt, then the rest. */
function urgency(found: Case): number {
  if (found.group === 'past') return 3
  if (found.troubles[0]?.kind === 'sos') return 0
  return isLifeAtRisk(found) ? 1 : 2
}

export function toCases(
  ids: Iterable<string>,
  around: (id: string) => Around,
  now: number,
): Case[] {
  return [...new Set(ids)]
    .map((id) => toCase(id, around(id), now))
    .filter((found) => found.group !== 'past' || now - found.at < DAY)
    .sort((a, b) => urgency(a) - urgency(b) || (a.group === 'past' ? b.at - a.at : a.at - b.at))
}

/** Why an agency has nothing left to do here. */
export function pastWord({ request, teams }: Case, now: number): string {
  const state = request && requestState(request, now)
  if (state === 'declined') return 'We said no'
  if (state === 'expired') return 'We did not answer in time'
  if (state === 'withdrawn') return 'The town took this request back'
  if (state === 'fulfilled') return 'The town closed this incident'
  return teams.length > 0 ? 'Our team did not go. The town goes on without us' : 'Our team is done'
}
