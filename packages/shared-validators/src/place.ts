import { z } from 'zod'

/**
 * What the pin on the map really shows. The citizen app lets someone report for
 * people who are elsewhere, and then all it has is the caller's own GPS or the
 * middle of the town. A team sent to that pin goes to the wrong place.
 *
 * exact: where the people are. caller: where the caller is. town: only the town.
 * disputed: where one caller said, while another who told of people in danger
 * meant a different place, and nobody has said yet which one is right.
 */
export const pinSchema = z.enum(['exact', 'caller', 'town', 'disputed'])
export type Pin = z.infer<typeof pinSchema>

export interface ReportPlace {
  pin: Pin
  /** In the caller's or the office's own words: "Across from the chapel". */
  landmark?: string
}

/** Flat-earth distance. Good to a few metres inside one province. */
export function kmBetween(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const rad = Math.PI / 180
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.hypot(x, y) * 6371
}

/** Two pins this close are one place for a team that arrives there. */
const ONE_PLACE_KM = 0.15

interface PinnedAt {
  place?: { lat: number; lng: number } | undefined
  /** The pin may be wrong. */
  doubt: boolean
}

/**
 * Two reports become one incident: do they mean the same place? A pin in doubt
 * can be anywhere, so it never agrees with another.
 */
export const isOnePlace = (a: PinnedAt, b: PinnedAt): boolean =>
  !a.doubt &&
  !b.doubt &&
  a.place !== undefined &&
  b.place !== undefined &&
  kmBetween(a.place, b.place) <= ONE_PLACE_KM

export const MAX_LANDMARK = 200

/** The one reading of report_ops for "can this pin be trusted, and what is near it". */
export function placeFromOps(ops: unknown): ReportPlace {
  const { requiresLocationFollowUp, placeDisputed, triage, nearestLandmark } = (ops ??
    {}) as Record<string, unknown>
  const { locationConfidence } = (triage ?? {}) as { locationConfidence?: unknown }
  const landmark =
    typeof nearestLandmark === 'string' ? nearestLandmark.trim().slice(0, MAX_LANDMARK) : ''
  return {
    pin:
      requiresLocationFollowUp !== true
        ? 'exact'
        : placeDisputed === true
          ? 'disputed'
          : locationConfidence === 'manual'
            ? 'town'
            : 'caller',
    ...(landmark && { landmark }),
  }
}
