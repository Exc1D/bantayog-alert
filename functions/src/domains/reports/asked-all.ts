import type { DocumentData } from 'firebase-admin/firestore'
import { isCounted, isTapped, saidDanger, type TalkMessage } from '@bantayog/shared-validators'

/**
 * "Do you still need help there?" went to everybody who waits. This is what the incident
 * shows of it, by report. Who did not answer stands here too: a phone that is silent may be
 * under water, and nobody may think that all is well because nobody complained.
 */
export interface Asked {
  /** The question. An answer to an older one says nothing about now. Empty: only asked in a call. */
  question: string
  /** When they were asked, or when they answered. */
  at: number
  /**
   * `called`: they reported by phone call, so only a call can ask them.
   * `wrote`: they wrote something of their own, and somebody has to read it.
   * `not_asked`: somebody else at this incident was asked, and they were not.
   */
  is: 'waiting' | 'called' | 'yes' | 'no' | 'unknown' | 'wrote' | 'not_asked'
  /** They told it to the office in a call, so somebody could ask about the hurt as well. */
  byPhone?: true
  /** The office called, and nobody picked up. */
  noPickUpAt?: number
  /** What we knew before anybody called. Nobody picking up ends a "no" from an earlier call. */
  before?: Omit<Asked, 'before' | 'last'>
  /** All of it before the last button, to take back that one and nothing else. */
  last?: Omit<Asked, 'last'>
}
type AskedAll = Record<string, Asked>

export const askedOn = (report: DocumentData | undefined) => (report?.askedAll ?? {}) as AskedAll
const fieldOf = (reportId: string) => `askedAll.${reportId}`

/** A new question clears what they said to the last one. */
export const nowAsked = (
  reportId: string,
  asked: Omit<Asked, 'is'>,
  is: 'waiting' | 'called' = 'waiting',
): DocumentData => ({ [fieldOf(reportId)]: { ...asked, is } satisfies Asked })

const TAPS: Record<string, Asked['is']> = { Yes: 'yes', No: 'no' }

/** What changes on the incident when this person taps or writes something. */
export function answered(
  shown: DocumentData,
  { reportId, talk, message }: { reportId: string; talk: TalkMessage[]; message: TalkMessage },
): DocumentData {
  const known = askedOn(shown)[reportId]
  if (!known || message.isSolved !== undefined) return {}
  const { question } = known
  const say = (is: Asked['is']) => ({
    [fieldOf(reportId)]: { question, at: message.at, is } satisfies Asked,
  })
  if (isCounted(talk, message)) {
    return message.answers === question ? say(TAPS[message.words] ?? 'unknown') : {}
  }
  // Another question was answered with one tap. Only bad news says something about this one.
  if (isTapped(message) && message.answers !== undefined && message.answers !== question) {
    return saidDanger([...talk, message]) ? say('wrote') : {}
  }
  // "No", and then "The water is back": the "No" is no longer true.
  return say('wrote')
}

const notAsked = (at: number): Asked => ({ question: '', at, is: 'not_asked' })

/** `undo`: the office pressed the wrong button. */
export type SaidByPhone = 'yes' | 'no' | 'unknown' | 'no_pick_up' | 'undo'

function afterCall({ last, ...known }: Asked, said: SaidByPhone, at: number): Asked {
  // "They need help" from an earlier call must not go together with one wrong button.
  if (said === 'undo') return last ?? known
  const { noPickUpAt: _, before: __, ...untried } = known
  // Nobody was spoken to, so an "all is well" from the phone was a slip, or is too old to
  // trust. Only "they need help" stays: nobody may be forgotten because they do not pick up.
  if (said === 'no_pick_up') {
    const kept = known.byPhone && known.is !== 'yes' ? (known.before ?? untried) : known
    return { ...kept, noPickUpAt: at, last: known }
  }
  const { before: ___, ...was } = known
  return {
    ...{ question: known.question, at, is: said, byPhone: true },
    ...{ before: known.before ?? was, last: known },
  }
}

/** What they said when the office called, and everybody there who was never asked. */
export function calledAgain(
  reportId: string,
  askedAll: AskedAll,
  { said, at, others }: { said: SaidByPhone; at: number; others: string[] },
): DocumentData {
  const missing = others.filter((id) => id !== reportId && !askedAll[id])
  return {
    ...Object.fromEntries(missing.map((id) => [fieldOf(id), notAsked(at)])),
    [fieldOf(reportId)]: afterCall(askedAll[reportId] ?? notAsked(at), said, at),
  }
}

interface Report {
  id: string
  data: DocumentData
}

/** One incident. Nobody speaks for whoever was not asked. */
export function askedTogether(reports: Report[]): { askedAll?: AskedAll } {
  const askedAll = Object.assign({}, ...reports.map(({ data }) => askedOn(data))) as AskedAll
  const [first] = Object.values(askedAll)
  if (!first) return {}
  for (const { id, data } of reports) {
    if (data.reporterRole === 'citizen') askedAll[id] ??= notAsked(first.at)
  }
  return { askedAll }
}

/** A report that stands on its own again takes its own answer along. */
export function askedApart(
  reportId: string,
  kept: DocumentData | undefined,
): { its: { askedAll?: AskedAll }; stays: { askedAll?: AskedAll } } {
  const { [reportId]: own, ...others } = askedOn(kept)
  return own
    ? { its: { askedAll: { [reportId]: own } }, stays: { askedAll: others } }
    : { its: {}, stays: {} }
}
