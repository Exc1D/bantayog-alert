/** What a town can ask the province for, in the middle of a sentence. */
export const PROVINCE_NEEDS = {
  people: 'more people',
  boat: 'a boat',
  ambulance: 'an ambulance',
  equipment: 'heavy equipment',
  other: 'something else',
} as const
export type ProvinceNeed = keyof typeof PROVINCE_NEEDS
export const isProvinceNeed = (value: unknown): value is ProvinceNeed =>
  typeof value === 'string' && Object.hasOwn(PROVINCE_NEEDS, value)

/** Stands on the incident, which both offices read. It names nobody. */
export interface ProvinceAsk {
  need: ProvinceNeed
  at: number
  answer?: 'helps' | 'cannot'
  answeredAt?: number
}
