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

/** What a citizen says is wrong with a post. */
export const FLAG_REASONS = ['untrue', 'hurtful', 'private', 'unrelated'] as const
export type FlagReason = (typeof FLAG_REASONS)[number]
export type FlagCounts = Partial<Record<FlagReason, number>>

/** How many said what. A flag of an older app has no reason and is not in here. */
export function flagCountsOf(value: unknown): FlagCounts {
  const counts = (value ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    FLAG_REASONS.flatMap((why) => {
      const many = counts[why]
      return typeof many === 'number' && many > 0 ? [[why, many]] : []
    }),
  )
}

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
