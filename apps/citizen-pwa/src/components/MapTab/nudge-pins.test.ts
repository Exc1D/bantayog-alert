import { describe, expect, it } from 'vitest'
import { nudgePins } from './nudge-pins.js'

describe('nudgePins', () => {
  it('leaves pins alone when there is room, and separates the ones that overlap', () => {
    const spots = [
      [100, 100],
      [102, 101],
      [100, 100],
      [400, 400],
    ] as const
    const nudges = nudgePins(spots)

    expect(nudges[0]).toEqual([0, 0])
    expect(nudges[3]).toEqual([0, 0])
    const ends = spots.map(([x, y], i) => [x + (nudges[i]?.[0] ?? 0), y + (nudges[i]?.[1] ?? 0)])
    for (const [i, a] of ends.entries()) {
      for (const b of ends.slice(i + 1)) {
        expect(
          Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0)),
        ).toBeGreaterThanOrEqual(44)
      }
    }
  })
})
