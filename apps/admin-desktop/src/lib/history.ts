import { isCode } from './incidents'
import { distance } from './words'

/** One line of an incident's history, as the server sends it. */
export interface HistoryLine {
  at: number
  what: string
  who?: string
  team?: string
  /** Whose place they took. */
  insteadOf?: string
  agencyId?: string
  reason?: string
  movedKm?: number
  /** On the last change of the place: what to send to take it back. */
  putBack?: string
}

const SOS_ANSWERS: Record<string, string> = {
  safe: 'They are safe',
  help_there: 'Help is with them',
}

type Words = (line: {
  who: string
  team: string
  agency: string
  reason: string
  insteadOf: string
  /** ", moved 415 m", or nothing. */
  moved: string
}) => string

const LINES: Record<string, Words> = {
  report_submitted: () => 'The report came in',
  awaiting_verify: ({ who }) => `${who} started checking it`,
  verified: ({ who }) => `${who} confirmed it is real`,
  cancelled_false_report: ({ who }) => `${who} marked it not real`,
  new: ({ who }) => `${who} put it back to be checked`,
  reopened: ({ who }) => `${who} opened it again`,
  closed: ({ who }) => `${who} closed it`,
  cancelled: () => 'The citizen took it back',
  citizen_cancelled: () => 'The citizen took it back',
  report_unpublished: ({ who }) => `${who} took it off the citizens’ map`,
  merge_duplicates: ({ who }) => `${who} joined other reports into this one`,
  separated: ({ who }) => `${who} made it its own incident again`,
  separated_from: ({ who }) => `${who} took a joined report out again`,
  place_set: ({ who, moved }) => `${who} set the place on the map${moved}`,
  place_put_back: ({ who, moved }) => `${who} put the old place back${moved}`,
  landmark_set: ({ who }) => `${who} wrote down the place`,
  agency_asked: ({ who, agency }) => `${who} asked ${agency} for a team`,
  agency_declined: ({ who, agency }) => `${agency} said no (${who})`,
  agency_answer_handled: ({ who, agency }) => `${who} decided to go on without ${agency}`,
  pending: ({ who, team, agency }) => `${who} sent ${team} (${agency})`,
  handed_over: ({ who, team, agency, insteadOf }) =>
    `${who} sent ${team} (${agency}) in place of ${insteadOf}`,
  accepted: ({ team }) => `${team} said yes`,
  acknowledged: ({ team }) => `${team} is getting ready`,
  en_route: ({ team }) => `${team} is on the way`,
  on_scene: ({ team }) => `${team} reached the scene`,
  resolved: ({ team }) => `${team} finished`,
  declined: ({ team }) => `${team} said no`,
  deadline_exceeded: ({ team }) => `${team} did not answer in time`,
  needs_admin: ({ team }) => `${team} did not answer in time`,
  timed_out: ({ team }) => `${team} did not answer in time`,
  unable_to_complete: ({ team }) => `${team} could not finish`,
  cancelled_team: ({ who, team }) => `${who} stopped ${team}`,
  superseded: ({ team }) => `${team} was replaced`,
  backup_requested: ({ team }) => `${team} asked for backup`,
  sos: ({ team }) => `${team} pressed SOS`,
  sos_answered: ({ who, team, reason }) =>
    `${who} answered the SOS of ${team}. ${SOS_ANSWERS[reason] ?? ''}`.trim(),
  agency_has_nobody: ({ who, team, agency }) =>
    `${who} said ${agency} has nobody to send in place of ${team}`,
  problem_handled: ({ who, team }) => `${who} decided nobody is needed in place of ${team}`,
}

// Not for reading: codes the server keeps for itself, and answers already in words.
const isWritten = ({ what, reason }: HistoryLine) =>
  Boolean(reason) && !['sos_answered', 'merge_duplicates'].includes(what) && !isCode(reason)

/** "Ana Reyes sent Carlo Nieva (MDRRMO)", or null for a line nobody needs. */
export function historyWords(line: HistoryLine, agencyName: (id: string) => string): string | null {
  // A cancelled report and a stopped team share one status.
  const what = line.what === 'cancelled' && line.team ? 'cancelled_team' : line.what
  const words = LINES[what]?.({
    who: line.who ?? 'The system',
    team: line.team ?? 'The responder',
    agency: line.agencyId ? agencyName(line.agencyId) : 'agency not known',
    reason: line.reason ?? '',
    insteadOf: line.insteadOf ?? 'another team',
    moved: line.movedKm ? `, moved ${distance(line.movedKm)}` : '',
  })
  if (!words) return null
  return isWritten(line) ? `${words}: “${line.reason ?? ''}”` : words
}
