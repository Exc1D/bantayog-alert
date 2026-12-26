import type { SituationUpdate } from '../../services/situation-updates.js'
import { MESSAGES } from '../../utils/translations.js'
import { CONDITIONS } from './conditions.js'

export interface PostGroup {
  /** The post on screen: the newest one with words of its own, if there is one. */
  lead: SituationUpdate
  /** Neighbors in the town who report the same, counted on the lead only. */
  voices: number
  barangays: string[]
  /** When the last of them spoke up. */
  latestAt: number
}

/** The words, unless the post was one tap and they only repeat the condition. */
export function ownWords({ condition, body }: SituationUpdate): string {
  // A post written by a newer app version can carry a condition this one does not know.
  const { labelKey } = (CONDITIONS as Partial<typeof CONDITIONS>)[condition] ?? CONDITIONS.other
  return Object.values(MESSAGES).some((messages) => messages[labelKey] === body) ? '' : body
}

/** Two neighbors agree when they report the same thing from the same town. */
export function topicOf({
  municipalityId,
  condition,
}: Pick<SituationUpdate, 'municipalityId' | 'condition'>): string {
  return `${municipalityId} ${condition}`
}

/** Someone who needs help is never one of many, and "something else" is never the same thing. */
export function canAgreeWith({ condition }: SituationUpdate): boolean {
  return condition !== 'needs_help' && condition !== 'other'
}

/** People, not posts: one person writing five times is still one neighbor. */
function countPeople(updates: readonly SituationUpdate[]): number {
  return new Set(updates.map(({ authorUid }) => authorUid)).size
}

/**
 * One card per voice worth reading. A one-tap post adds a neighbor to the
 * newest post that reports the same, instead of a card that repeats it.
 */
export function groupPosts(updates: readonly SituationUpdate[]): PostGroup[] {
  const topics = new Map<string, SituationUpdate[]>()
  for (const update of updates.filter(canAgreeWith)) {
    const topic = topicOf(update)
    topics.set(topic, [...(topics.get(topic) ?? []), update])
  }
  return updates.flatMap((update): PostGroup[] => {
    const same = topics.get(topicOf(update)) ?? []
    const lead = same.find(ownWords) ?? same[0] ?? update
    if (update === lead) {
      const barangays = same.map(({ barangayLabel }) => barangayLabel?.trim() ?? '').filter(Boolean)
      return [
        {
          lead,
          voices: Math.max(1, countPeople(same)),
          barangays: [...new Set(barangays)],
          latestAt: Math.max(lead.createdAt, ...same.map(({ createdAt }) => createdAt)),
        },
      ]
    }
    const isRepeat = same.length > 0 && !ownWords(update)
    return isRepeat ? [] : [{ lead: update, voices: 1, barangays: [], latestAt: update.createdAt }]
  })
}
