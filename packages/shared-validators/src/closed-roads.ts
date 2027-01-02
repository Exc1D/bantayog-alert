import { z } from 'zod'
import { kmBetween } from './place.js'
import { entriesOf, type Kept } from './town-help.js'

/**
 * Roads and bridges that the town's office has closed, on the public record of the town
 * beside the places to go. A road that is open again is taken off the list.
 */

/** "trucks": the water is too deep for a car or a motorcycle, and a truck still gets through. */
export const ROAD_STATES = ['closed', 'trucks'] as const
export type RoadState = (typeof ROAD_STATES)[number]

export const MAX_ROAD_NOTE = 160

/** Water falls and trees are cleared: after this long it only *was* closed. */
const OLD_MS = 12 * 60 * 60_000
/** Roads wind, so the way is wider than the straight line, and the longer it is the more. */
const NEAR_WAY_KM = 0.5
const NEAR_WAY_PART = 0.15

const pointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})

export const closedRoadSchema = z
  .object({
    /** "Bagasbas bridge" */
    name: z.string().trim().min(1).max(80),
    state: z.enum(ROAD_STATES),
    /** Why, and until when. */
    note: z.string().trim().max(MAX_ROAD_NOTE).optional(),
    location: pointSchema,
  })
  .strict()

export type ClosedRoadInput = z.infer<typeof closedRoadSchema>
export type ClosedRoad = ClosedRoadInput & Kept

export const closedRoadsOf = (town: Record<string, unknown> | undefined): ClosedRoad[] =>
  entriesOf<ClosedRoadInput>(closedRoadSchema, town?.roads).sort((a, b) =>
    a.name.localeCompare(b.name),
  )

/** What a team presses when it stands before one: "The road is blocked. We look for another way". */
export const saysRoadBlocked = (words: string): boolean => words.startsWith('The road is blocked')

export const isOldRoadWord = ({ updatedAt }: Pick<Kept, 'updatedAt'>, now: number): boolean =>
  now - updatedAt > OLD_MS

interface Point {
  lat: number
  lng: number
}

/** How far a place is from the straight line between two others. */
function kmFromWay(place: Point, from: Point, to: Point): number {
  // Degrees of longitude are shorter than those of latitude, away from the equator.
  const narrow = Math.cos((from.lat * Math.PI) / 180)
  const flat = ({ lat, lng }: Point) => ({ x: (lng - from.lng) * narrow, y: lat - from.lat })
  const end = flat(to)
  const at = flat(place)
  const length = end.x ** 2 + end.y ** 2
  const along = length === 0 ? 0 : (at.x * end.x + at.y * end.y) / length
  const part = Math.min(1, Math.max(0, along))
  return kmBetween(place, {
    lat: from.lat + (to.lat - from.lat) * part,
    lng: from.lng + (to.lng - from.lng) * part,
  })
}

/** Nobody knows which road a team takes, so this only says what to ask about. */
export const roadsNearWay = <T extends { location: Point }>(
  roads: T[],
  from: Point,
  to: Point,
): T[] => {
  const near = Math.max(NEAR_WAY_KM, kmBetween(from, to) * NEAR_WAY_PART)
  return roads.filter(({ location }) => kmFromWay(location, from, to) <= near)
}
