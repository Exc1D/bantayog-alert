import {
  canBeSent,
  byDanger,
  isLate,
  isLifeAtRisk,
  isWaitingForAnswer,
  isWorking,
  requestState,
  type Incident,
  type Responder,
  type Team,
} from './incidents'
import { TOWNS } from './scope'
import { isForLevel, lookAt, turnOf, type Around, type Look, type Watch } from './troubles'

export interface Town {
  id: string
  label: string
  check: number
  send: number
  waiting: number
  working: number
  ready: number
  risk: number
  /** Incidents with a problem the town still has time to decide about. */
  deciding: number
  /** Incidents the town has not dealt with in time. */
  stuck: { incident: Incident; look: Look }[]
}

type Count = 'check' | 'send' | 'waiting' | 'working'

/** Where one incident stands, seen from the province. */
function columnOf(look: Look, { teams, requests }: Around, now: number): Count | null {
  if (look.stage === 'check') return 'check'
  if (look.stage === 'close' || look.stage === 'done') return null
  const going = teams.filter(isWorking)
  if (going.some((team) => !isWaitingForAnswer(team))) return 'working'
  if (going.some((team) => !isLate(team, now))) return 'waiting'
  return requests.some((request) => requestState(request, now) === 'pending') ? 'waiting' : 'send'
}

const turnOfTown = ({ stuck: [first] }: Town) => (first ? turnOf(first.look.troubles) : 0)

export const openWork = (town: Town) => town.check + town.send + town.waiting + town.working

/** The town that needs the province most comes first. */
export function toTowns(
  {
    incidents,
    teams,
    responders,
  }: { incidents: Incident[]; teams: Team[]; responders: Responder[] },
  around: (id: string) => Around,
  watch: Watch,
): Town[] {
  const { now } = watch
  const out = new Set(teams.filter(isWorking).map((team) => team.responderUid))
  return TOWNS.map(({ id, label }) => {
    const town: Town = {
      id,
      label,
      check: 0,
      send: 0,
      waiting: 0,
      working: 0,
      risk: 0,
      deciding: 0,
      stuck: [],
      ready: responders.filter((r) => r.townId === id && canBeSent(r) && !out.has(r.uid)).length,
    }
    for (const incident of incidents.filter((one) => one.townId === id).sort(byDanger)) {
      const about = around(incident.id)
      const look = lookAt(incident, about, now)
      const column = columnOf(look, about, now)
      if (column) town[column] += 1
      if (isLifeAtRisk(incident)) town.risk += 1
      const troubles = look.troubles.filter((trouble) => isForLevel(trouble, incident, watch))
      if (troubles.length > 0 || look.overdue) {
        town.stuck.push({ incident, look: { ...look, troubles } })
      } else if (look.troubles.length > 0) {
        town.deciding += 1
      }
    }
    // Someone of ours in danger is the first thing the province must see, then what the town asks.
    town.stuck.sort((a, b) => turnOf(b.look.troubles) - turnOf(a.look.troubles))
    return town
  }).sort(
    (a, b) =>
      turnOfTown(b) - turnOfTown(a) ||
      b.stuck.length - a.stuck.length ||
      b.risk - a.risk ||
      openWork(b) - openWork(a) ||
      a.label.localeCompare(b.label),
  )
}
