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

const ring = (places: number, far: number): Point[] =>
  Array.from({ length: places }, (_, i) => ({
    x: far * Math.cos((2 * Math.PI * i) / places),
    y: far * Math.sin((2 * Math.PI * i) / places),
  }))
/** Where it is, then close around it, then a little further. */
const AROUND = [{ x: 0, y: 0 }, ...ring(6, 1), ...ring(12, 2)]

/**
 * How far to move each of these to the side, so that none covers another or one of `taken`.
 * Undefined when there is no room: then it has to go under them.
 */
export function besides(points: Point[], taken: Point[], px: number): (Point | undefined)[] {
  const all = [...taken]
  return points.map(({ x, y }) => {
    const free = AROUND.map((step) => ({ x: step.x * px, y: step.y * px })).find((step) =>
      all.every((one) => Math.hypot(x + step.x - one.x, y + step.y - one.y) >= px * 0.9),
    )
    if (free) all.push({ x: x + free.x, y: y + free.y })
    return free
  })
}
