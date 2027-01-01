import { TEAM_WORDS } from '@bantayog/shared-validators'
import type { Job } from '../data/job'
import type { Saved } from '../data/outbox'
import { recall, remember } from '../lib/remember'

/** refused: the office does not have it, and it will not get there by itself. */
export type SosState = 'none' | 'sending' | 'refused' | 'open' | 'answered'

/** Only this is shouted in red. Once the office has it, the screen helps to stay calm. */
export const isUnsent = (state: SosState) => state === 'sending' || state === 'refused'

/** What was the last answer when the SOS was pressed. Any other answer is for this one. */
const pressedStore = (jobId: string) => `sos-pressed:${jobId}`
const closedStore = (jobId: string) => `sos:${jobId}`

type SosJob = Pick<Job, 'id' | 'sosAt' | 'sosPressedAt' | 'sosAnsweredAt'> & {
  waiting: Saved[]
  refused: Saved[]
}
const hasSos = (saved: Saved[]) => saved.some(({ update }) => update.kind === 'sos')
const hasSosAgain = (saved: Saved[]) =>
  saved.some(({ update }) => update.kind === 'sos' && update.isAgain)

/** For the office, which reads English. */
export const SAFE = TEAM_WORDS.safe
/** Both times are by the clock of this phone, which can be wrong. */
export const saidSafe = ({
  says,
  waiting,
  sosAt = 0,
  sosPressedAt = sosAt,
}: Pick<Job, 'says'> & SosJob) =>
  (says?.text === SAFE && says.at >= sosPressedAt) ||
  waiting.some(({ update }) => update.kind === 'say' && update.text === SAFE)

/** "Answered" only when the office says so. Everything else is a guess, and could kill. */
export function sosState({ id, waiting, refused, sosAt, sosAnsweredAt = 0 }: SosJob): SosState {
  // The office still has the first one, but thinks that they are safe.
  if (hasSosAgain(waiting)) return 'sending'
  if (hasSosAgain(refused)) return 'refused'
  if (sosAt !== undefined) return 'open'
  if (hasSos(waiting)) return 'sending'
  if (hasSos(refused)) return 'refused'
  const answerBefore = recall(pressedStore(id))
  // It was sent, and the job on this screen is older than that.
  if (typeof answerBefore === 'number' && sosAnsweredAt === answerBefore) return 'open'
  return sosAnsweredAt === 0 || recall(closedStore(id)) === sosAnsweredAt ? 'none' : 'answered'
}

type Answered = Pick<Job, 'id' | 'sosAnsweredAt'>

export function rememberPressed({ id, sosAnsweredAt = 0 }: Answered): void {
  remember(pressedStore(id), sosAnsweredAt)
}

/** They read the answer, or they are safe and it never got there. */
export function rememberClosed({ id, sosAnsweredAt }: Answered): void {
  remember(pressedStore(id), null)
  if (sosAnsweredAt !== undefined) remember(closedStore(id), sosAnsweredAt)
}
