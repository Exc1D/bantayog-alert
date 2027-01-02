/**
 * What the office does in the community feed: it posts, it says if a neighbor's
 * post is true, and it stops somebody who misuses it. Only the server writes these.
 */

/** Stands where a post names its town, so that every town sees it. */
export const WHOLE_PROVINCE = 'province'
export const MAX_POST_WORDS = 500
export const MAX_VERDICT_WORDS = 300

/** What the office says about a neighbor's post. */
export interface Verdict {
  isTrue: boolean
  words: string
  /** "Daet MDRRMO" */
  office: string
  at: number
}

export function verdictOf(value: unknown): Verdict | undefined {
  const { isTrue, words, office, at } = (value ?? {}) as Record<string, unknown>
  if (typeof isTrue !== 'boolean' || typeof office !== 'string' || typeof at !== 'number') {
    return undefined
  }
  return { isTrue, office, at, words: typeof words === 'string' ? words : '' }
}

/** Why somebody may not post for a while. They are told, so it has to be one of these. */
export const STOP_REASONS = ['untrue', 'hurtful', 'unrelated'] as const
export type StopReason = (typeof STOP_REASONS)[number]

/** What the person is told when they try to post. */
export interface PostingStop {
  office: string
  why: StopReason
  /** Null until the office allows it again. */
  until: number | null
}

export function postingStopOf(value: unknown): PostingStop | undefined {
  const { office, why, until } = (value ?? {}) as Record<string, unknown>
  if (typeof office !== 'string' || !STOP_REASONS.includes(why as StopReason)) return undefined
  return { office, why: why as StopReason, until: typeof until === 'number' ? until : null }
}
