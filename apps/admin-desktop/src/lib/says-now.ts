import { DONE_STATUSES, type Incident } from './incidents'
import type { StillGoing } from './still-going'
import { ago, count } from './words'

/** `over` only when everybody who answered says so. One "yes" is enough to go and look. */
export function saysNow({ stillGoing, status, changedAt }: Incident): 'over' | 'still' | undefined {
  if (!stillGoing || DONE_STATUSES.includes(status)) return undefined
  // What they said before it was opened again is about the first time.
  if (status === 'reopened' && stillGoing.at < changedAt) return undefined
  return stillGoing.yes > 0 ? 'still' : 'over'
}

export function stillGoingLine({ yes, no, at }: StillGoing, now: number): string {
  const when = ago(at, now)
  if (no === 0) return `They say it still happens, ${when}`
  if (yes === 0)
    return no === 1 ? `They say it is over, ${when}` : `All ${String(no)} say it is over, ${when}`
  const over = `${String(no)} ${no === 1 ? 'says' : 'say'} it is over`
  return `${count(yes, 'person', 'people')} ${yes === 1 ? 'says' : 'say'} it still happens, ${over}, ${when}`
}
