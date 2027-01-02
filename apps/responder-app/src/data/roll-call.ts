import {
  isCallingForHelp,
  NEEDS_HELP,
  rollCallsOf,
  type RollCall,
  type RollCallAnswer,
} from '@bantayog/shared-validators'
import { recall, remember } from '../lib/remember'
import type { Saved, Update } from './outbox'

export const SAFE_NOW = 'I am safe' satisfies RollCallAnswer

/**
 * What it is for them now, the most urgent first.
 * help: they need help by their own word, and nobody at the office has reached them yet.
 * reached: the office says that it has reached them. They can say that it is not so.
 * safe, over: they said so a while ago, and may have to take it back.
 */
const STATES = ['help', 'reached', 'asked', 'safe', 'over'] as const
export type RollCallState = (typeof STATES)[number]

/** Nothing waits for an answer. A bar stays, in case it was a slip or things got worse. */
export const isQuiet = (state: RollCallState) => state === 'safe' || state === 'over'

/** What the office asks all of its people at once. */
export interface RollCallNow extends RollCall {
  state: RollCallState
  /** Whose office to call. */
  townId?: string
  /** Since when their word waits on this phone. Not there once the office has it. */
  unsentSince?: number
  /** What they said before. It may have to be taken back while this question is open. */
  before?: RollCallNow
}

type HereUpdate = Extract<Update, { kind: 'here' }>
/** Everything about this on the phone begins like this. It is not for the next person. */
export const ROLL_CALL = 'roll-call'
const ANSWERED = `${ROLL_CALL}-answered`
const REACHED = `${ROLL_CALL}-reached`

/** The server took it, and the live copy of the question may not show it yet. */
export function rememberHere({ callId, text }: HereUpdate, at: number): void {
  remember(ANSWERED, { callId, text, at })
}

/** They saw that the office has reached them, and it is so. */
export function rememberReached({ settledAt }: RollCall): void {
  remember(REACHED, settledAt)
}

/** Who can come now, and who is safe, says nothing after this. */
const OLD_MS = 12 * 60 * 60_000

type Word = { text: string; at: number } | undefined

/**
 * Theirs, and the office may not have it yet. A call for help counts also when its question
 * is gone: then it stands on the `first` one, as it does for the server.
 */
function waitingWord({ id, answer }: RollCall, mine: Saved[], all: RollCall[]): Word {
  const isFirst = all[0]?.id === id
  const isGone = (callId: string) => !all.some((one) => one.id === callId)
  const said = mine.flatMap(({ update, at, isRefused }) =>
    update.kind === 'here' && !isRefused ? [{ ...update, at }] : [],
  )
  return (
    said
      // It went out after a newer one did, and the office already has that.
      .filter(({ at }) => at >= (answer?.at ?? 0))
      .filter(
        ({ callId, text }) => callId === id || (isFirst && text === NEEDS_HELP && isGone(callId)),
      )
      .at(-1)
  )
}

/** The server has it, and the live copy is behind. That copy also knows if they were reached. */
function arrivedWord({ id, answer }: RollCall): string | undefined {
  const sent = recall(ANSWERED) as { callId: string; text: string; at: number } | null
  const isNewer = sent?.callId === id && sent.at > (answer?.at ?? 0) && sent.text !== answer?.text
  return isNewer ? sent.text : undefined
}

/** Newer than whatever the office did before. */
const withWord = (call: RollCall, text: string | undefined): RollCall =>
  text === undefined ? call : { ...call, answer: { text, at: Infinity, gotAt: Infinity } }

/** And since when it is so. */
function stateOf(call: RollCall): [RollCallState, number] | undefined {
  const { kind, answer, at, rangAt = at, settledAt = 0 } = call
  if (isCallingForHelp(call)) return ['help', Infinity]
  if (!answer) return ['asked', rangAt]
  if (answer.text === NEEDS_HELP) {
    return [recall(REACHED) === settledAt ? 'over' : 'reached', settledAt]
  }
  return kind === 'safe' ? ['safe', answer.at] : undefined
}

/** Undefined when nothing waits for them. `responder`: their own record. */
export function toRollCall(
  responder: unknown,
  mine: Saved[],
  now: number,
): RollCallNow | undefined {
  const all = rollCallsOf(responder)
  const { municipalityId } = (responder ?? {}) as { municipalityId?: unknown }
  const open = all.flatMap((call): RollCallNow[] => {
    const waiting = waitingWord(call, mine, all)
    const known = withWord(call, waiting?.text ?? arrivedWord(call))
    const found = stateOf(known)
    if (!found) return []
    const [state, since] = found
    if (now - since > OLD_MS) return []
    return [
      {
        ...{ ...known, state },
        ...(typeof municipalityId === 'string' && { townId: municipalityId }),
        ...(waiting && { unsentSince: waiting.at }),
      },
    ]
  })
  const [first, ...rest] = STATES.flatMap((state) => open.filter((one) => one.state === state))
  const before = rest.find(({ state }) => isQuiet(state))
  return first && { ...first, ...(before && first.state === 'asked' && { before }) }
}
