import type { AlertDoc } from '@bantayog/shared-types'
import { SIGNAL_LEVELS, type SignalLevel } from '@bantayog/shared-ui/sky'

const NAMED_SIGNAL = /signal\s*(?:no\.?|number|numero|blg\.?|#)?\s*([1-5])\b/gi
/** Not at the dot in "No. 3". */
const SENTENCES = /[.!?\n](?!\s*\d)/
const TAKEN_DOWN = /\b(?:lifted|lowered|cancell?ed|removed|inalis|tinanggal|ibinaba)\b/i

/**
 * The signal a text speaks of. Undefined when it names none, and null when it
 * must not be drawn: two different signals, or one that is over.
 */
function signalIn(text: string): SignalLevel | null | undefined {
  const about = text.split(SENTENCES).filter((sentence) => sentence.search(NAMED_SIGNAL) >= 0)
  const levels = new Set(
    about.flatMap((sentence) => [...sentence.matchAll(NAMED_SIGNAL)].map(([, no]) => Number(no))),
  )
  if (levels.size === 0) return undefined
  if (levels.size > 1 || about.some((sentence) => TAKEN_DOWN.test(sentence))) return null
  return SIGNAL_LEVELS.find((level) => levels.has(level))
}

/** Alerts carry no signal field, so it is read from the words: the title first, then the body. */
export function signalOf({ title, body }: Pick<AlertDoc, 'title' | 'body'>): SignalLevel | null {
  const inTitle = signalIn(title)
  return (inTitle === undefined ? signalIn(body) : inTitle) ?? null
}
