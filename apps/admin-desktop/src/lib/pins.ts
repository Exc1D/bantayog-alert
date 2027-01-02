interface Point {
  x: number
  y: number
}

/** Puts things that lie within `px` of each other on screen into one group. */
export function groupNear<T>(items: T[], at: (item: T) => Point, px: number): T[][] {
  const groups: { center: Point; items: T[] }[] = []
  for (const item of items) {
    const { x, y } = at(item)
    const near = groups.find(({ center }) => Math.hypot(center.x - x, center.y - y) < px)
    if (near) near.items.push(item)
    else groups.push({ center: { x, y }, items: [item] })
  }
  return groups.map((group) => group.items)
}

/** `n` places in a ring around a point, at least `px` from each other. */
export function spreadAround(center: Point, n: number, px: number): Point[] {
  const radius = Math.max(px * 0.7, (px * n) / (2 * Math.PI) + 4)
  return Array.from({ length: n }, (_, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) }
  })
}

const AROUND = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.8, 0.8],
  [-0.8, 0.8],
] as const

/** How far to move each of these to the side, so that none covers another or one of `taken`. */
export function besides(points: Point[], taken: Point[], px: number): Point[] {
  const all = [...taken]
  return points.map(({ x, y }) => {
    const [dx, dy] =
      AROUND.find(([stepX, stepY]) =>
        all.every((one) => Math.hypot(x + stepX * px - one.x, y + stepY * px - one.y) >= px * 0.9),
      ) ?? AROUND[0]
    all.push({ x: x + dx * px, y: y + dy * px })
    return { x: dx * px, y: dy * px }
  })
}
