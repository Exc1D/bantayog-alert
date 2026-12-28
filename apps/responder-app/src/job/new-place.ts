import type { JobNow } from '../data/job'
import { recall, remember } from '../lib/remember'
import { AT_NEW_PLACE } from '../lib/words'

/**
 * The place moved after they got to the old one. For the server they are at the
 * scene, and there is no way back from that. For them, "I'm here" comes next again.
 */
const store = (jobId: string) => `to-new-place:${jobId}`

const lastSaid = (job: JobNow) => job.says?.at ?? 0

/** Keeps how old their last words were, so that only newer ones can say that they are there. */
export function goToNewPlace(job: JobNow): void {
  remember(store(job.id), lastSaid(job))
}

const saysThere = ({ waiting }: JobNow) =>
  waiting.find(({ update }) => update.kind === 'say' && update.text === AT_NEW_PLACE)

const officeKnows = (job: JobNow, since: number) =>
  job.says?.text === AT_NEW_PLACE && lastSaid(job) > since

export function isToNewPlace(job: JobNow): boolean {
  const since = recall(store(job.id))
  if (job.now !== 'at_scene' || typeof since !== 'number') return false
  return !saysThere(job) && !officeKnows(job, since)
}

/** "I'm here" can be taken back for a moment. After that it counts, whatever they say next. */
export function settleNewPlace(job: JobNow, now: number): void {
  const since = recall(store(job.id))
  if (typeof since !== 'number') return
  const there = saysThere(job)
  if (officeKnows(job, since) || (there && there.heldUntil <= now)) remember(store(job.id), null)
}
