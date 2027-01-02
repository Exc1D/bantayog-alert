/** What a town can ask the province for, in the middle of a sentence. */
export const PROVINCE_NEEDS = {
  people: 'more people',
  boat: 'a boat',
  ambulance: 'an ambulance',
  equipment: 'heavy equipment',
  other: 'other help',
} as const
export type ProvinceNeed = keyof typeof PROVINCE_NEEDS
export const isProvinceNeed = (value: unknown): value is ProvinceNeed =>
  typeof value === 'string' && Object.hasOwn(PROVINCE_NEEDS, value)

/**
 * One thing that a town asked for. All of them stand on the incident, which both offices
 * read, each with its own answer: a "no" to one must not hide the promise of another.
 * They name nobody.
 */
export interface ProvinceAsk {
  need: ProvinceNeed
  at: number
  answer?: 'helps' | 'cannot'
  answeredAt?: number
  /** The town needs it no more, and the province had said yes: somebody may be on the way. */
  withdrawnAt?: number
}
