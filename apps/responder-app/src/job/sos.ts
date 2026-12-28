import type { Job } from '../data/job'
import type { Saved } from '../data/outbox'
import { recall, remember } from '../lib/remember'

/** refused: the office does not have it, and it will not get there by itself. */
export type SosState = 'none' | 'sending' | 'refused' | 'open' | 'answered'

/** What was the last answer when the SOS was pressed. Any other answer is for this one. */
const pressedStore = (jobId: string) => `sos-pressed:${jobId}`
const closedStore = (jobId: string) => `sos:${jobId}`

type SosJob = Pick<Job, 'id' | 'sosAt' | 'sosAnsweredAt'> & { waiting: Saved[]; refused: Saved[] }
const hasSos = (saved: Saved[]) => saved.some(({ update }) => update.kind === 'sos')

/** "Answered" only when the office says so. Everything else is a guess, and could kill. */
export function sosState({ id, waiting, refused, sosAt, sosAnsweredAt = 0 }: SosJob): SosState {
  if (sosAt !== undefined) return 'open'
  if (hasSos(waiting)) return 'sending'
  if (hasSos(refused)) return 'refused'
  const answerBefore = recall(pressedStore(id))
  // It was sent, and the job on this screen is older than that.
  if (typeof answerBefore === 'number' && sosAnsweredAt === answerBefore) return 'open'
  return sosAnsweredAt === 0 || recall(closedStore(id)) === sosAnsweredAt ? 'none' : 'answered'
}

export function rememberPressed({ id, sosAnsweredAt = 0 }: SosJob): void {
  remember(pressedStore(id), sosAnsweredAt)
}

/** They read the answer, or they are safe and it never got there. */
export function rememberClosed({ id, sosAnsweredAt }: SosJob): void {
  remember(pressedStore(id), null)
  if (sosAnsweredAt !== undefined) remember(closedStore(id), sosAnsweredAt)
}
