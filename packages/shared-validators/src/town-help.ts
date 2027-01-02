import { z } from 'zod'
import { MAX_LANDMARK } from './place.js'
import { mdrrmoHotlineSchema } from './municipalities.js'

/**
 * Where people can go and whom they can call, as their town's office keeps it on the
 * public record of the town. Both lists are maps by id, so that two people who change
 * different entries never undo each other.
 */

/** In the order people need them. "ready" is not open yet, and opens when it is needed. */
export const SHELTER_STATES = ['open', 'full', 'ready'] as const
export type ShelterState = (typeof SHELTER_STATES)[number]

const MAX_NAME = 80
export const MAX_SHELTER_NOTE = 160
/** Far more than any town has, and far less than one record can hold. */
export const MAX_TOWN_ENTRIES = 80

export const shelterSchema = z
  .object({
    name: z.string().trim().min(1).max(MAX_NAME),
    state: z.enum(SHELTER_STATES),
    barangay: z.string().trim().max(MAX_NAME).optional(),
    landmark: z.string().trim().max(MAX_LANDMARK).optional(),
    /** "Bring blankets. Pets are welcome." */
    note: z.string().trim().max(MAX_SHELTER_NOTE).optional(),
    location: z
      .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
      .optional(),
  })
  .strict()

export const townNumberSchema = z
  .object({ name: z.string().trim().min(1).max(MAX_NAME), phone: mdrrmoHotlineSchema })
  .strict()

export interface Kept {
  id: string
  /** When the office last said so. */
  updatedAt: number
}
export type ShelterInput = z.infer<typeof shelterSchema>
export type TownNumberInput = z.infer<typeof townNumberSchema>
export type Shelter = ShelterInput & Kept
export type TownNumber = TownNumberInput & Kept

const keptAt = z.object({ updatedAt: z.number() })

/** One broken entry must not hide the others. */
export function entriesOf<T>(schema: z.ZodObject, value: unknown): (T & Kept)[] {
  if (typeof value !== 'object' || value === null) return []
  const known = schema.extend(keptAt.shape).loose()
  return Object.entries(value).flatMap(([id, entry]) => {
    const parsed = known.safeParse(entry)
    return parsed.success ? [{ ...(parsed.data as T & Kept), id }] : []
  })
}

type TownRecord = Record<string, unknown> | undefined

/** Open ones first, because that is where people can go now. */
export const sheltersOf = (town: TownRecord): Shelter[] =>
  entriesOf<ShelterInput>(shelterSchema, town?.shelters).sort(
    (a, b) =>
      SHELTER_STATES.indexOf(a.state) - SHELTER_STATES.indexOf(b.state) ||
      a.name.localeCompare(b.name),
  )

export const townNumbersOf = (town: TownRecord): TownNumber[] =>
  entriesOf<TownNumberInput>(townNumberSchema, town?.numbers).sort((a, b) =>
    a.name.localeCompare(b.name),
  )
