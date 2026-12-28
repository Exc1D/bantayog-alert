import type {
  DocumentData,
  DocumentReference,
  Firestore,
  Transaction,
} from 'firebase-admin/firestore'
import { isActiveTeamStatus } from './dispatch-scope.js'

/**
 * An agency sees only its own teams. When its team could not go and the town
 * then sends someone else, the agency would wait for ever with a problem that
 * is already solved. So whoever solves it leaves the time on those teams.
 */

const NO_ANSWER: readonly unknown[] = ['pending', 'needs_admin', 'timed_out']
const COULD_NOT_GO: readonly unknown[] = ['declined', 'unable_to_complete']

/** The admin app has the same rule: `needsHelp` in its lib/troubles.ts. */
const JUST_BEFORE_MS = 10 * 60_000
/** The office ended it, and knew what they had asked for. */
const STOPPED: readonly unknown[] = ['cancelled', 'superseded']

/** They asked for help while there, just before the end of the job, or after it. */
function helpAskedAt(team: DocumentData): number {
  const at = Number(team.backupRequestedAt ?? 0)
  const endedAt = Number(team.statusUpdatedAt ?? 0)
  const since = STOPPED.includes(team.status) ? endedAt : endedAt - JUST_BEFORE_MS
  return isActiveTeamStatus(team.status) || at > since ? at : 0
}

/** When this team last ran into trouble that nobody has dealt with, or 0. */
function troubleAt(team: DocumentData, now: number): number {
  const deadline = Number(team.acknowledgementDeadlineAt)
  const at = Math.max(
    COULD_NOT_GO.includes(team.status) ? Number(team.statusUpdatedAt) : 0,
    NO_ANSWER.includes(team.status) && deadline <= now ? deadline : 0,
    helpAskedAt(team),
  )
  return at > Math.max(Number(team.movedOnAt ?? 0), Number(team.handledAt ?? 0)) ? at : 0
}

/** The agency's own people need more help here, so it may send more of them. */
export const needsMoreFromAgency = (team: DocumentData, now: number): boolean =>
  troubleAt(team, now) > 0 || (team.sosOpen === true && isActiveTeamStatus(team.status))

/** Transaction read: call before the transaction's first write. */
export async function readTeamsInTrouble(
  tx: Transaction,
  db: Firestore,
  reportId: string,
  at: number,
): Promise<DocumentReference[]> {
  const teams = await tx.get(db.collection('dispatches').where('reportId', '==', reportId))
  const isOpen = (team: DocumentData) => troubleAt(team, at) > 0 || team.helpOpen === true
  return teams.docs.filter((d) => isOpen(d.data())).map((d) => d.ref)
}

export function writeMovedOn(
  tx: Transaction,
  teams: DocumentReference[],
  at: number,
  /** Written by the caller itself. */
  except: string[] = [],
): void {
  for (const team of teams) {
    if (!except.includes(team.id)) tx.update(team, { movedOnAt: at, helpOpen: false })
  }
}
