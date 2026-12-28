import { ASK_KINDS, ON_IT, type AskKind } from '@bantayog/shared-validators'
import { recall, remember } from '../lib/remember'
import { toMillis } from '../lib/to-millis'
import { record, text, toIncident, type Incident } from './incident'
import type { Saved, Update } from './outbox'

interface Answer {
  text: string
  at: number
}

/** One thing the office wants to know, or wants done. */
export interface Ask {
  id: string
  kind: AskKind
  words: string
  at: number
  /** What it is about, for somebody who was not sent there. */
  about?: Incident
  /** The office has it. */
  answer?: Answer
}

export interface AskNow extends Ask {
  /** By their own word, which the office may not have yet. */
  said?: string
}

/** A question of a newer server that this build does not know can still be answered in words. */
export function toAsk(value: unknown): Ask | undefined {
  const { id, kind, words, at, about, answer } = record(value)
  if (!text(id) || !text(words)) return undefined
  const { text: answered, at: answeredAt } = record(answer)
  return {
    ...{ id: text(id), words: text(words), at: toMillis(at) ?? 0 },
    kind: ASK_KINDS.find((one) => one === kind) ?? 'yes_no',
    ...(about !== undefined && { about: toIncident(about) }),
    ...(text(answered) && { answer: { text: text(answered), at: toMillis(answeredAt) ?? 0 } }),
  }
}

type AnswerUpdate = Extract<Update, { kind: 'answer' }>
export const ANSWERED = 'answered:'

/** The server took it, and the live copy of the question may not show it yet. */
export function rememberAnswer(jobId: string, { askId, text }: AnswerUpdate, at: number): void {
  remember(ANSWERED + jobId, { askId, text, at })
}

function newestKnown(ask: Ask, jobId: string): Answer | undefined {
  const sent = recall(ANSWERED + jobId) as (Answer & { askId: string }) | null
  if (sent?.askId !== ask.id || sent.at <= (ask.answer?.at ?? 0)) return ask.answer
  return { text: sent.text, at: sent.at }
}

export function withAnswer(ask: Ask, jobId: string, mine: Saved[]): AskNow {
  const answer = newestKnown(ask, jobId)
  const waiting = mine
    .map(({ update }) => update)
    .filter((update) => update.kind === 'answer' && update.askId === ask.id)
    .at(-1) as AnswerUpdate | undefined
  const said = waiting?.text ?? answer?.text
  return { ...ask, ...(answer && { answer }), ...(said && { said }) }
}

/** They are still doing it, or have said nothing yet. */
export const needsAnswer = ({ said }: AskNow) => said === undefined || said === ON_IT
