import type { JobNow } from '../data/Jobs'
import { recall, remember } from '../lib/remember'

export type SosState = 'none' | 'sending' | 'open' | 'answered'

const storeOf = (jobId: string) => `sos:${jobId}`

export function sosState({ id, waiting, sosAt, sosAnsweredAt }: JobNow): SosState {
  if (sosAt !== undefined) return 'open'
  if (waiting.some(({ update }) => update.kind === 'sos')) return 'sending'
  if (sosAnsweredAt === undefined || recall(storeOf(id)) === sosAnsweredAt) return 'none'
  return 'answered'
}

/** They read that the office answered. */
export function closeSos({ id, sosAnsweredAt }: JobNow): void {
  if (sosAnsweredAt !== undefined) remember(storeOf(id), sosAnsweredAt)
}
