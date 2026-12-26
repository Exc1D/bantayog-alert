import type { SituationUpdate } from '../../services/situation-updates.js'
import { MESSAGES } from '../../utils/translations.js'
import { CONDITIONS } from './conditions.js'

export interface PostGroup {
  /** The newest post, and the one on screen. */
  lead: SituationUpdate
  /** Every post this card stands for. */
  ids: string[]
  /** Neighbors in the town who say the same, counted on their newest post only. */
  voices: number
  barangays: string[]
}

/** The words, unless the post was one tap and they only repeat the condition. */
export function ownWords({ condition, body }: SituationUpdate): string {
  // A post written by a newer app version can carry a condition this one does not know.
  const { labelKey } = (CONDITIONS as Partial<typeof CONDITIONS>)[condition] ?? CONDITIONS.other
  return Object.values(MESSAGES).some((messages) => messages[labelKey] === body) ? '' : body
}

/** People, not posts: one person writing five times is still one neighbor. */
export function countPeople(updates: readonly SituationUpdate[]): number {
  return new Set(updates.map(({ authorUid }) => authorUid)).size
}

/**
 * One card per voice worth reading. A one-tap post adds a name to the newest
 * post that says the same, instead of a card that repeats it. Someone who
 * needs help always keeps their own card.
 */
export function groupPosts(updates: readonly SituationUpdate[]): PostGroup[] {
  const newest = new Map<string, PostGroup>()
  const groups: PostGroup[] = []
  for (const update of updates) {
    const topic = `${update.municipalityId} ${update.condition}`
    const group = newest.get(topic)
    const isOwnCard = update.condition === 'needs_help'
    if (group && !isOwnCard && !ownWords(update)) {
      group.ids.push(update.id)
      continue
    }
    const same = updates.filter(
      ({ municipalityId, condition }) =>
        municipalityId === update.municipalityId && condition === update.condition,
    )
    const barangays = same.map(({ barangayLabel }) => barangayLabel?.trim() ?? '').filter(Boolean)
    const added: PostGroup = {
      lead: update,
      ids: [update.id],
      voices: group || isOwnCard ? 1 : countPeople(same),
      barangays: [...new Set(barangays)],
    }
    if (!group) newest.set(topic, added)
    groups.push(added)
  }
  return groups
}
