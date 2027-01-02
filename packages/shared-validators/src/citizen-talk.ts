/**
 * What the office and the person who reported write to each other about one
 * report. Ready questions are in the phone's language and need one tap.
 */

export const MAX_TALK_WORDS = 300
/** Messages of a citizen that the office has not read. Then they have to wait. */
export const MAX_UNREAD = 10

export const CITIZEN_ASKS = {
  hurt: { kind: 'yes_no', en: 'Is anybody hurt?', fil: 'May nasaktan ba?' },
  people: {
    kind: 'how_many',
    en: 'How many people need help?',
    fil: 'Ilang tao ang kailangan ng tulong?',
  },
  safe: { kind: 'yes_no', en: 'Are you safe where you are?', fil: 'Ligtas ka ba kung nasaan ka?' },
  still: { kind: 'yes_no', en: 'Is it still happening?', fil: 'Nangyayari pa ba ito?' },
  where: {
    kind: 'words',
    en: 'Where exactly is it? Tell us something near it.',
    fil: 'Saan ito mismo? Magsabi ng bagay na malapit dito.',
  },
  wait: {
    kind: 'tell',
    en: 'We are working on it. Keep your phone near you.',
    fil: 'Inaaksyunan na namin ito. Ilagay ang phone sa tabi mo.',
  },
} as const satisfies Record<string, { kind: TalkKind; en: string; fil: string }>

export type CitizenAsk = keyof typeof CITIZEN_ASKS

/** How it can be answered. Something that is only told needs no answer. */
export type TalkKind = 'yes_no' | 'how_many' | 'words' | 'tell'
const KINDS: readonly unknown[] = ['yes_no', 'how_many', 'words', 'tell']

export interface TalkMessage {
  id: string
  from: 'office' | 'citizen'
  words: string
  at: number
  kind: TalkKind
  /** Then the phone has it in Filipino too. */
  ready?: CitizenAsk
  /** Their answer to "Is the problem solved?" */
  isSolved?: boolean
  /** Which office wrote it, like "Daet MDRRMO". */
  office?: string
  /** The alert did not get through, so somebody has to call them. */
  noRing?: true
}

const isAsk = (value: unknown): value is CitizenAsk =>
  typeof value === 'string' && Object.hasOwn(CITIZEN_ASKS, value)

const isWriter = (value: unknown): value is TalkMessage['from'] =>
  value === 'office' || value === 'citizen'

/** What a message may also carry. Anything that is not right is left out. */
const extras = ({
  ready,
  isSolved,
  noRing,
  office,
}: Record<string, unknown>): Pick<TalkMessage, 'ready' | 'isSolved' | 'noRing' | 'office'> => ({
  ...(typeof office === 'string' && { office }),
  ...(isAsk(ready) && { ready }),
  ...(typeof isSolved === 'boolean' && { isSolved }),
  ...(noRing === true && { noRing: true as const }),
})

function toMessage(value: unknown): TalkMessage[] {
  const doc = (value ?? {}) as Record<string, unknown>
  const { id, from, words, at, kind } = doc
  if (typeof id !== 'string' || typeof words !== 'string' || typeof at !== 'number') return []
  if (!isWriter(from)) return []
  const how = KINDS.includes(kind) ? (kind as TalkKind) : 'words'
  return [{ ...{ id, from, words, at, kind: how }, ...extras(doc) }]
}

/** Oldest first. Anything that is not a message is left out. */
export const talkOf = (value: unknown): TalkMessage[] =>
  Array.isArray(value) ? value.flatMap(toMessage).sort((a, b) => a.at - b.at) : []

/** The question that still waits for the citizen, if there is one. */
export function openQuestion(talk: TalkMessage[]): TalkMessage | undefined {
  const last = talk.filter(({ kind, from }) => from === 'citizen' || kind !== 'tell').pop()
  return last?.from === 'office' ? last : undefined
}

/** What the office has not read: a word from the office means that it read what stood there. */
export function unreadOf(talk: TalkMessage[], officeSeenAt = 0): TalkMessage[] {
  const wroteAt = talk.filter(({ from }) => from === 'office').pop()?.at ?? 0
  return talk.filter(({ from, at }) => from === 'citizen' && at > Math.max(wroteAt, officeSeenAt))
}

const isCitizen = ({ from }: TalkMessage) => from === 'citizen'
const isDanger = ({ ready }: TalkMessage, { words }: TalkMessage) =>
  (ready === 'safe' && words === 'No') || (ready === 'hurt' && words === 'Yes')

/** They said that they are not safe, or that somebody is hurt, and the office has not answered. */
export function saidDanger(talk: TalkMessage[]): boolean {
  const asked = talk.filter(({ from, kind }) => from === 'office' && kind !== 'tell').pop()
  if (!asked) return false
  const after = talk.slice(talk.indexOf(asked) + 1)
  const answer = after.find(isCitizen)
  return (
    answer !== undefined &&
    isDanger(asked, answer) &&
    after.slice(after.indexOf(answer)).every(isCitizen)
  )
}
