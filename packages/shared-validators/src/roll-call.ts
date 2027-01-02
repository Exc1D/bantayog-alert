/**
 * What an office can ask all of its own responders at once. The alert that wakes the
 * phone and the two apps must say the same, so the words live here. Every answer is one tap.
 */
export const ROLL_CALLS = {
  come: {
    en: 'Can you come to work now?',
    fil: 'Makakapasok ka ba sa trabaho ngayon?',
    answers: ['In 15 minutes', 'In 30 minutes', 'In 1 hour or more', "I can't come"],
  },
  safe: { en: 'Are you safe?', fil: 'Ligtas ka ba?', answers: ['I am safe', 'I need help'] },
  test: {
    en: 'This is a test. Did your phone make a sound?',
    fil: 'Pagsubok lang ito. Tumunog ba ang telepono mo?',
    answers: ['It made a sound', 'No sound'],
  },
  tell: { en: 'Read this', fil: 'Basahin ito', answers: ['I read it'] },
} as const satisfies Record<string, { en: string; fil: string; answers: readonly string[] }>

export type RollCallKind = keyof typeof ROLL_CALLS
export type RollCallAnswer = (typeof ROLL_CALLS)[RollCallKind]['answers'][number]

export const ROLL_CALL_KINDS = Object.keys(ROLL_CALLS) as [RollCallKind, ...RollCallKind[]]

/** Somebody has to call them now. It stays on every screen of the office until then. */
export const NEEDS_HELP = 'I need help' satisfies RollCallAnswer

/** Whose phones ring. Nobody who is on an incident: the radio is for them. */
export const ROLL_CALL_WHO = ['everyone', 'on_duty', 'off_duty'] as const
export type RollCallWho = (typeof ROLL_CALL_WHO)[number]

export const MAX_ROLL_CALL_WORDS = 200

/**
 * Where it stands on each responder who was asked, the most important first. "Are you safe?"
 * and "Can you come?" have their own place: a test of the phones by another office must not
 * take away who has not answered yet, and who is on the way.
 */
export const ROLL_CALL_FIELDS = ['safeCall', 'comeCall', 'rollCall'] as const
const PLACES = { safe: 'safeCall', come: 'comeCall', tell: 'rollCall', test: 'rollCall' } as const
export const rollCallField = (kind: RollCallKind): (typeof ROLL_CALL_FIELDS)[number] => PLACES[kind]

/** As it stands on each responder who was asked. Only the server writes it. */
export interface RollCall {
  id: string
  kind: RollCallKind
  /** What the office added: where to come, or the whole message. */
  words: string
  /** "Daet MDRRMO" */
  office: string
  /** The number of an agency that asked. A town's own number is known already. */
  phone?: string
  at: number
  /** How many were asked. Some of them may have been asked something else since. */
  asked?: number
  /** Their phone rang for it again. */
  rangAt?: number
  /** The alert did not get through, so somebody has to call them. */
  noRing?: true
  answer?: { text: string; at: number; gotAt: number }
  /** They asked for help, and the office has reached them. */
  settledAt?: number
  /** "Daet MDRRMO" */
  settledBy?: string
}

const record = (value: unknown) => (value ?? {}) as Record<string, unknown>
const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''
const time = (value: unknown) => (typeof value === 'number' ? value : 0)

function answerOf(value: unknown): Pick<RollCall, 'answer'> {
  const { text, at, gotAt } = record(value)
  return isText(text) ? { answer: { text, at: time(at), gotAt: time(gotAt) || time(at) } } : {}
}

/** Nothing when this build does not know the question: a newer server may ask other things. */
export function rollCallOf(value: unknown): RollCall | undefined {
  const { id, kind, words, office, at, rangAt, noRing, answer, settledAt, ...more } = record(value)
  const known = ROLL_CALL_KINDS.find((one) => one === kind)
  if (!isText(id) || !known) return undefined
  return {
    ...{ id, kind: known, at: time(at) },
    ...{ words: isText(words) ? words : '', office: isText(office) ? office : '' },
    ...(time(rangAt) > 0 && { rangAt: time(rangAt) }),
    ...(noRing === true && { noRing }),
    ...answerOf(answer),
    ...(time(settledAt) > 0 && { settledAt: time(settledAt) }),
    ...(isText(more.phone) && { phone: more.phone }),
    ...(time(more.asked) > 0 && { asked: time(more.asked) }),
    ...(isText(more.settledBy) && { settledBy: more.settledBy }),
  }
}

/** All that stands on one responder. "Are you safe?" comes first. */
export function rollCallsOf(responder: unknown): RollCall[] {
  const all = record(responder)
  return ROLL_CALL_FIELDS.flatMap((field) => rollCallOf(all[field]) ?? [])
}

/** By the clock of the server, also when the tap waited hours for signal. */
export const isCallingForHelp = ({ answer, settledAt = 0 }: RollCall): boolean =>
  answer?.text === NEEDS_HELP && answer.gotAt > settledAt
