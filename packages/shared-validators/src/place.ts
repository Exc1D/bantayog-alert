import { z } from 'zod'

/**
 * What the pin on the map really shows. The citizen app lets someone report for
 * people who are elsewhere, and then all it has is the caller's own GPS or the
 * middle of the town. A team sent to that pin goes to the wrong place.
 *
 * exact: where the people are. caller: where the caller is. town: only the town.
 */
export const pinSchema = z.enum(['exact', 'caller', 'town'])
export type Pin = z.infer<typeof pinSchema>

export interface ReportPlace {
  pin: Pin
  /** In the caller's or the office's own words: "Across from the chapel". */
  landmark?: string
}

export const MAX_LANDMARK = 200

/** The one reading of report_ops for "can this pin be trusted, and what is near it". */
export function placeFromOps(ops: unknown): ReportPlace {
  const { requiresLocationFollowUp, triage, nearestLandmark } = (ops ?? {}) as Record<
    string,
    unknown
  >
  const { locationConfidence } = (triage ?? {}) as { locationConfidence?: unknown }
  const landmark =
    typeof nearestLandmark === 'string' ? nearestLandmark.trim().slice(0, MAX_LANDMARK) : ''
  return {
    pin:
      requiresLocationFollowUp !== true
        ? 'exact'
        : locationConfidence === 'manual'
          ? 'town'
          : 'caller',
    ...(landmark && { landmark }),
  }
}
