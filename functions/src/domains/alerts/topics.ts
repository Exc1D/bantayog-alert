import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'

export type Language = 'en' | 'fil'
const LANGUAGES: Language[] = ['en', 'fil']
/** A phone whose town nobody knows rings for every town. Too often is better than never. */
const ANY = 'any'

/** Every phone is in exactly one. So one warning never rings twice on it. */
export const topicOf = (townId: string | undefined, language: Language): string =>
  `warnings-${townId ?? ANY}-${language}`

export const isTown = (id: string): boolean =>
  CAMARINES_NORTE_MUNICIPALITIES.some((town) => town.id === id)

/** Firebase takes no more in one condition. */
const MOST_IN_ONE = 5

/** A warning that names no town is for everybody. */
export function topicsFor(townIds: string[]): { language: Language; topics: string[] }[] {
  const towns = townIds.length > 0 ? townIds : CAMARINES_NORTE_MUNICIPALITIES.map((town) => town.id)
  return LANGUAGES.map((language) => ({
    language,
    topics: [undefined, ...towns].map((id) => topicOf(id, language)),
  }))
}

export const conditionsOf = (topics: string[]): string[] =>
  Array.from({ length: Math.ceil(topics.length / MOST_IN_ONE) }, (_, i) =>
    topics
      .slice(i * MOST_IN_ONE, (i + 1) * MOST_IN_ONE)
      .map((topic) => `'${topic}' in topics`)
      .join(' || '),
  )
