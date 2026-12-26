type Nudge = readonly [dx: number, dy: number]

export const NO_NUDGE: Nudge = [0, 0]

/** A finger needs this much room. */
const ROOM = 46

/** Beside, above and below the spot, one step out and then two. */
const TRIES: readonly Nudge[] = [
  NO_NUDGE,
  ...[1, 2].flatMap((step) =>
    [
      [1, 0],
      [-1, 0],
      [0, -1],
      [0, 1],
      [0.8, -0.8],
      [-0.8, -0.8],
    ].map(([x = 0, y = 0]): Nudge => [x * ROOM * step, y * ROOM * step]),
  ),
]

/** How far to move each pin, in pixels, so that none covers another. The first ones stay put. */
export function nudgePins(spots: readonly (readonly [x: number, y: number])[]): Nudge[] {
  const placed: (readonly [number, number])[] = []
  return spots.map(([x, y]) => {
    const nudge =
      TRIES.find(([dx, dy]) =>
        placed.every(([px, py]) => Math.hypot(x + dx - px, y + dy - py) >= ROOM - 2),
      ) ?? NO_NUDGE
    placed.push([x + nudge[0], y + nudge[1]])
    return nudge
  })
}
