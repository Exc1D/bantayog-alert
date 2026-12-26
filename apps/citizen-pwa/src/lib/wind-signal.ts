import type { AlertDoc } from '@bantayog/shared-types'

export const SIGNAL_LEVELS = [1, 2, 3, 4, 5] as const
export type SignalLevel = (typeof SIGNAL_LEVELS)[number]

/** The sky for each PAGASA wind signal. */
export type StormSky = `storm${SignalLevel}`

const STORM_SKIES = {
  1: 'storm1',
  2: 'storm2',
  3: 'storm3',
  4: 'storm4',
  5: 'storm5',
} as const satisfies Record<SignalLevel, StormSky>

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

export function stormSky(level: SignalLevel): StormSky {
  return STORM_SKIES[level]
}

export function levelOfSky(sky: string): SignalLevel | undefined {
  return SIGNAL_LEVELS.find((level) => sky === stormSky(level))
}
