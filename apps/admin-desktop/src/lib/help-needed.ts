import type { AskedAll } from './asked-all'
import { DONE_STATUSES, type Incident } from './incidents'
import { ago, count } from './words'

/**
 * `over` only when every single person says so, and nobody was hurt or trapped there. One
 * "yes" is enough to go. All else is `unclear`: silence never means that all is well.
 */
export type HelpNeeded = 'over' | 'needed' | 'unclear'

/** The crash may be over, and the man still bleed. Only a call can tell. */
const mayBeHurt = ({ lifeSafety: life, askedAll }: Pick<Incident, 'lifeSafety' | 'askedAll'>) =>
  (life?.trapped === true || life?.injured === true) && askedAll?.isNoByPhone !== true

const totalOf = ({ yes, no, unknown, wrote, waiting, called }: AskedAll) =>
  yes + no + unknown + wrote + waiting + called

export function helpNeeded(incident: Incident): HelpNeeded | undefined {
  const { askedAll, status, changedAt } = incident
  if (!askedAll || DONE_STATUSES.includes(status)) return undefined
  // What they said before it was opened again is about the first time.
  const { answeredAt = askedAll.askedAt } = askedAll
  if (status === 'reopened' && answeredAt < changedAt) return undefined
  if (askedAll.yes > 0) return 'needed'
  return askedAll.no === totalOf(askedAll) && incident.partial !== true && !mayBeHurt(incident)
    ? 'over'
    : 'unclear'
}

type Says = 'yes' | 'no' | 'unknown' | 'wrote' | 'waiting' | 'called'
/** For one person, and then for some of many: "1 of 3 still needs help". */
const SAID: [Says, alone: string, one: string, more: string][] = [
  ['yes', 'They still need help', 'still needs help', 'still need help'],
  ['no', 'They say no help is needed', 'says no help is needed', 'say no help is needed'],
  ['unknown', 'They do not know if help is needed', 'does not know', 'do not know'],
  ['wrote', 'They wrote something new', 'wrote something new', 'wrote something new'],
  ['waiting', 'No answer yet', 'did not answer', 'did not answer'],
  ['called', 'They reported by phone. Call them', 'reported by phone', 'reported by phone'],
]

export function helpLine(incident: Incident, now: number): string {
  const { askedAll, lifeSafety } = incident
  if (!askedAll) return ''
  const total = totalOf(askedAll)
  const said = SAID.filter(([says]) => askedAll[says] > 0)
  const words = said.map(([says, alone, one, more], i) => {
    const n = askedAll[says]
    if (total === 1) return alone
    if (n === total) return `All ${String(n)} ${more}`
    return `${String(n)}${i === 0 ? ` of ${String(total)}` : ''} ${n === 1 ? one : more}`
  })
  const { answeredAt, askedAt, noPickUpAt } = askedAll
  const when = answeredAt ? ago(answeredAt, now) : `asked ${ago(askedAt, now)}`
  const tried = noPickUpAt ? `. Nobody picked up, ${ago(noPickUpAt, now)}` : ''
  const line = `${words.join(', ')}, ${when}${tried}`
  if (!mayBeHurt(incident) || askedAll.no === 0 || askedAll.yes > 0) return line
  return `${line}. But people were ${lifeSafety?.trapped ? 'trapped' : 'hurt'}, so call them${noPickUpAt ? ' again' : ''}`
}

export const showingOf = (some: number, all: number) =>
  `Showing ${String(some)} of ${count(all, 'incident')}.`
