import type { DocumentData } from 'firebase-admin/firestore'
import { isCounted, isTapped, saidDanger, type TalkMessage } from '@bantayog/shared-validators'

/**
 * "Do you still need help there?" went to everybody who waits. This is what the incident
 * shows of it, by report. Who did not answer stands here too: a phone that is silent may be
 * under water, and nobody may think that all is well because nobody complained.
 */
export interface Asked {
  /** The question. An answer to an older one says nothing about now. */
  question: string
  /** When they were asked, or when they answered. */
  at: number
  /**
   * `called`: they reported by phone call, so only a call can ask them.
   * `wrote`: they wrote something of their own, and somebody has to read it.
   */
  is: 'waiting' | 'called' | 'yes' | 'no' | 'unknown' | 'wrote'
  /** They told it to the office in a call, so somebody could ask about the hurt as well. */
  byPhone?: true
  /** The office called, and nobody picked up. */
  noPickUpAt?: number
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

/** What they said when the office called. Nobody picked up: what we knew is still all we know. */
export const calledAgain = (
  reportId: string,
  known: Asked,
  { said, at }: { said: 'yes' | 'no' | 'unknown' | 'no_pick_up'; at: number },
): DocumentData => ({
  [fieldOf(reportId)]: (said === 'no_pick_up'
    ? { ...known, noPickUpAt: at }
    : { question: known.question, at, is: said, byPhone: true }) satisfies Asked,
})

interface Report {
  id: string
  data: DocumentData
}

/** One incident. Whoever was not asked did not answer, so nobody speaks for them. */
export function askedTogether(reports: Report[]): { askedAll?: AskedAll } {
  const askedAll = Object.assign({}, ...reports.map(({ data }) => askedOn(data))) as AskedAll
  const [first] = Object.values(askedAll)
  if (!first) return {}
  for (const { id, data } of reports) {
    if (data.reporterRole === 'citizen') askedAll[id] ??= { ...first, is: 'waiting' }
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
