import type { JobNow } from '../data/job'
import type { Saved } from '../data/outbox'
import { recall, remember } from '../lib/remember'
import { AT_NEW_PLACE } from '../lib/words'

/**
 * The place moved after they got to the old one. For the server they are at the
 * scene, and there is no way back from that. For them, "I'm here" comes next again.
 */
const store = (jobId: string) => `to-new-place:${jobId}`

/** Only words newer than these can say that they are there: the place can move twice. */
interface Trip {
  since: number
  /** "We are at the new place", about the one before. */
  old: string[]
}

const isThere = ({ update }: Saved) => update.kind === 'say' && update.text === AT_NEW_PLACE

/** What can still be taken back about being there, because the place has moved again. */
export const heldThere = ({ waiting }: JobNow, now: number) =>
  waiting.filter((one) => isThere(one) && one.heldUntil > now).map(({ id }) => id)

export function goToNewPlace({ id, says, waiting }: JobNow): void {
  const before = waiting.filter(isThere)
  const trip: Trip = {
    since: Math.max(says?.at ?? 0, ...before.map(({ at }) => at)),
    old: before.map((one) => one.id),
  }
  remember(store(id), trip)
}

const saysThere = ({ waiting }: JobNow, { old }: Trip) =>
  waiting.find((one) => isThere(one) && !old.includes(one.id))

const officeKnows = ({ says }: JobNow, { since }: Trip) =>
  says?.text === AT_NEW_PLACE && says.at > since

export function isToNewPlace(job: JobNow): boolean {
  const trip = recall(store(job.id)) as Trip | null
  if (job.now !== 'at_scene' || !trip) return false
  return !saysThere(job, trip) && !officeKnows(job, trip)
}

/** "I'm here" can be taken back for a moment. After that it counts, whatever they say next. */
export function settleNewPlace(job: JobNow, now: number): void {
  const trip = recall(store(job.id)) as Trip | null
  if (!trip) return
  const there = saysThere(job, trip)
  if (officeKnows(job, trip) || (there && there.heldUntil <= now)) remember(store(job.id), null)
}
