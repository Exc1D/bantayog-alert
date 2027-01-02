import { expect, it } from 'vitest'
import { besides, groupNear, spreadAround } from './pins'

const at = (x: number) => ({ x, y: 0 })

it('puts pins that would cover each other in one group, and loses none', () => {
  expect(groupNear([at(0), at(10), at(200)], (p) => p, 36)).toEqual([[at(0), at(10)], [at(200)]])
})

it('spreads pins on the same spot so each can be tapped', () => {
  for (const n of [2, 3, 8]) {
    const ring = spreadAround({ x: 0, y: 0 }, n, 36)
    ring.forEach((a, i) => {
      ring.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(30)
      })
    })
  }
})

it('moves a mark beside what it would cover, and leaves one alone that stands free', () => {
  const spot = { x: 50, y: 50 }
  const [first, second, free] = besides([spot, spot, { x: 300, y: 300 }], [spot], 36)
  expect(first).not.toEqual({ x: 0, y: 0 })
  expect(second).not.toEqual(first)
  expect(free).toEqual({ x: 0, y: 0 })
})

it('says so when there is no room at all, and takes a wider place before that', () => {
  const spot = { x: 0, y: 0 }
  const close = [spot, ...spreadAround(spot, 6, 36)]
  const [wide] = besides([spot], close, 36)
  expect(Math.hypot(wide?.x ?? 0, wide?.y ?? 0)).toBeGreaterThan(50)
  const crowd = Array.from({ length: 121 }, (_, i) => ({
    x: ((i % 11) - 5) * 20,
    y: (Math.floor(i / 11) - 5) * 20,
  }))
  expect(besides([spot], crowd, 36)).toEqual([undefined])
})
