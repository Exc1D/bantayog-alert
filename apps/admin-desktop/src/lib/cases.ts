import { isWorking, requestState, type HelpRequest, type Incident, type Team } from './incidents'
import { townName } from './scope'
import { isLostTeam, troublesWith, type Around, type Trouble } from './troubles'

type About = Pick<
  Incident,
  'id' | 'type' | 'severity' | 'townId' | 'town' | 'barangay' | 'place' | 'lifeSafety'
>

/** One incident as an agency sees it: a town's request, its own team, or both. */
export interface Case extends About {
  group: 'answer' | 'moving' | 'past'
  /** Our people were sent and are not going. The town is still waiting for us. */
  lost: boolean
  request?: HelpRequest
  teams: Team[]
  at: number
}

const DAY = 24 * 60 * 60_000

/** The request says more than a team's own copy, but there may be only a team. */
function about(id: string, request: HelpRequest | undefined, teams: Team[]): About {
  const known = request?.incident ?? teams.find((team) => team.incident)?.incident
  const townId = (request ?? teams[0])?.townId ?? ''
  const lifeSafety =
    request?.incident?.lifeSafety ?? teams.find((team) => team.lifeSafety)?.lifeSafety
  const unknown = {
    type: 'other',
    severity: 'medium',
    town: townName(townId),
    barangay: '',
  } as const
  const { type, severity, town, barangay } = known ?? unknown
  return {
    ...{ id, townId, type, severity, town, barangay },
    ...(known?.place && { place: known.place }),
    ...(lifeSafety && { lifeSafety }),
  }
}

/**
 * What an agency has to act on. Its people saying no is its problem only while
 * a town still counts on its yes. Otherwise the town already decides who goes.
 */
export function ownTroubles({ teams, requests, sos }: Around, now: number): Trouble[] {
  const [request] = requests
  const promised = request !== undefined && requestState(request, now) === 'accepted'
  return troublesWith({ teams, sos, requests: [] }, now).filter(
    (trouble) => promised || !isLostTeam(trouble),
  )
}

function toCase(id: string, around: Around, now: number): Case {
  const { teams, requests } = around
  // Requests arrive newest first; an older one for the same incident is history.
  const request = requests[0]
  const state = request && requestState(request, now)
  const going = teams.some(isWorking)
  const lost = !going && ownTroubles(around, now).some(isLostTeam)
  return {
    ...about(id, request, teams),
    group: state === 'pending' || lost ? 'answer' : going ? 'moving' : 'past',
    lost,
    teams,
    at: request?.createdAt ?? teams[0]?.sentAt ?? 0,
    ...(request && { request }),
  }
}

export function toCases(
  ids: Iterable<string>,
  around: (id: string) => Around,
  now: number,
): Case[] {
  return [...new Set(ids)]
    .map((id) => toCase(id, around(id), now))
    .filter((found) => found.group !== 'past' || now - found.at < DAY)
    .sort((a, b) => (a.group === 'past' ? b.at - a.at : a.at - b.at))
}

/** Why an agency has nothing left to do here. */
export function pastWord({ request, teams }: Case, now: number): string {
  const state = request && requestState(request, now)
  if (state === 'declined') return 'We said no'
  if (state === 'expired') return 'We did not answer in time'
  if (state === 'fulfilled') return 'The town closed this incident'
  return teams.length > 0
    ? 'Our team could not go. The town goes on without us'
    : 'Our team is done'
}
