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

/** One tap on the phone of the citizen. It says nothing without the question. */
const TAPPED: readonly string[] = ['Yes', 'No', "I don't know"]
export const isTapped = ({ from, words }: Pick<TalkMessage, 'from' | 'words'>) =>
  from === 'citizen' && TAPPED.includes(words)

/** For everybody who still waits for a team. Nothing here promises that one is coming. */
export const WORDS_TO_ALL = {
  still: CITIZEN_ASKS.still,
  listed: {
    kind: 'tell',
    en: 'Many people need help right now. We have your report. Keep your phone near you.',
    fil: 'Maraming nangangailangan ng tulong ngayon. Nasa amin ang report mo. Ilagay ang phone sa tabi mo.',
  },
  worse: {
    kind: 'tell',
    en: 'Is it worse now, or is somebody hurt? Call 911 at once.',
    fil: 'Lumala ba, o may nasaktan? Tumawag agad sa 911.',
  },
  higher: {
    kind: 'tell',
    en: 'If the water rises, go to a higher place now. Do not walk through the flood.',
    fil: 'Kung tumataas ang tubig, pumunta na sa mas mataas na lugar. Huwag lumusong sa baha.',
  },
  inside: {
    kind: 'tell',
    en: 'We cannot travel while the wind is this strong. Stay inside, away from the windows.',
    fil: 'Hindi kami makabiyahe habang ganito kalakas ang hangin. Manatili sa loob, malayo sa mga bintana.',
  },
} as const satisfies Record<string, { kind: TalkKind; en: string; fil: string }>

export type WordsToAll = keyof typeof WORDS_TO_ALL

/**
 * "Stay inside" kills in a burning house, in rising water, and next to somebody who beats
 * them. Such words only go to the
 * kinds of report that they are right for. A kind that is not here does not get them.
 */
const ONLY_FOR: Partial<Record<WordsToAll, readonly string[]>> = {
  higher: ['flood', 'storm_surge', 'typhoon'],
  inside: ['typhoon', 'medical'],
}

/** Whether somebody who reported all of these may be told this. */
export const isRightFor = (ready: WordsToAll, types: readonly string[]): boolean => {
  const only = ONLY_FOR[ready]
  return only === undefined || types.every((type) => only.includes(type))
}

/** All that a phone has in its own language. */
export const READY_TALK = { ...CITIZEN_ASKS, ...WORDS_TO_ALL }
export type ReadyTalk = keyof typeof READY_TALK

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
  ready?: ReadyTalk
  /** Their answer to "Is the problem solved?" */
  isSolved?: boolean
  /** Which office wrote it, like "Daet MDRRMO". */
  office?: string
  /** The alert did not get through, so somebody has to call them. */
  noRing?: true
  /** It went to everybody who waits. Nobody had read what this person wrote. */
  toAll?: true
}

const isReady = (value: unknown): value is ReadyTalk =>
  typeof value === 'string' && Object.hasOwn(READY_TALK, value)

const isWriter = (value: unknown): value is TalkMessage['from'] =>
  value === 'office' || value === 'citizen'

/** What a message may also carry. Anything that is not right is left out. */
const extras = ({
  ready,
  isSolved,
  noRing,
  toAll,
  office,
}: Record<string, unknown>): Pick<
  TalkMessage,
  'ready' | 'isSolved' | 'noRing' | 'toAll' | 'office'
> => ({
  ...(typeof office === 'string' && { office }),
  ...(isReady(ready) && { ready }),
  ...(typeof isSolved === 'boolean' && { isSolved }),
  ...(noRing === true && { noRing: true as const }),
  ...(toAll === true && { toAll: true as const }),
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

const needsAnswer = ({ kind, from }: TalkMessage) => from === 'citizen' || kind !== 'tell'

/**
 * What was written to this one person. A message to everybody is no answer to them, and one
 * tap on a question to everybody is nothing that somebody has to read: it is counted.
 */
function between(talk: TalkMessage[]): TalkMessage[] {
  let isAskedToAll = false
  return talk.filter((message) => {
    const isJustCounted = isAskedToAll && isTapped(message)
    if (needsAnswer(message)) isAskedToAll = message.toAll === true
    return message.toAll !== true && !isJustCounted
  })
}

/** One tap on a question to everybody. It counts at once, so it never waits to be read. */
export const isCounted = (talk: TalkMessage[], message: TalkMessage): boolean =>
  isTapped(message) && !between(talk).some(({ id }) => id === message.id)

/** The question that still waits for the citizen, if there is one. */
export function openQuestion(talk: TalkMessage[]): TalkMessage | undefined {
  const last = talk.filter(needsAnswer).pop()
  if (last?.from === 'office') return last
  // A question to everybody came on top of one to them, and that one is still open.
  const own = between(talk).filter(needsAnswer).pop()
  return own?.from === 'office' ? own : undefined
}

/** What the office has not read: a word from the office means that it read what stood there. */
export function unreadOf(talk: TalkMessage[], officeSeenAt = 0): TalkMessage[] {
  const own = between(talk)
  const wroteAt = own.filter(({ from }) => from === 'office').pop()?.at ?? 0
  return own.filter(({ from, at }) => from === 'citizen' && at > Math.max(wroteAt, officeSeenAt))
}

const isCitizen = ({ from }: TalkMessage) => from === 'citizen'
const isDanger = ({ ready }: TalkMessage, { words }: TalkMessage) =>
  (ready === 'safe' && words === 'No') || (ready === 'hurt' && words === 'Yes')

/** They said that they are not safe, or that somebody is hurt, and the office has not answered. */
export function saidDanger(all: TalkMessage[]): boolean {
  const talk = between(all)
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
