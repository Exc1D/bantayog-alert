import { DONE_STATUSES, isWorking, requestState, stageOf, type Incident } from './incidents'
import type { Around } from './troubles'
import { doneStatus, type Names } from './words'

export const NOT_REAL_ALREADY = 'It was already marked as not real.'
export const CLOSED_ALREADY = 'It was already closed.'

type About = Pick<Incident, 'status' | 'mergedInto'>

/** What became of an incident that is over, for whoever was still deciding about it. */
export function alreadyOver({ status, mergedInto }: About): string | null {
  if (mergedInto) return 'It was already joined with another report.'
  if (status === 'cancelled_false_report') return NOT_REAL_ALREADY
  if (status === 'closed') return CLOSED_ALREADY
  return DONE_STATUSES.includes(status) ? `It is already over: ${doneStatus(status)}.` : null
}

/** Only a report that nobody confirmed yet can be marked as not real. */
export function alreadyReal(incident: About, around: Around, names: Names, now: number) {
  if (stageOf(incident, []) === 'check') return null
  const sent = around.teams.filter(isWorking).map(names.team)
  if (sent.length > 0)
    return `${sent.join(' and ')} ${sent.length > 1 ? 'were' : 'was'} already sent.`
  const asked = around.requests.find((one) => requestState(one, now) === 'pending')
  if (asked) return `${names.agency(asked.agencyId)} was already asked.`
  return 'It was already confirmed as real.'
}
