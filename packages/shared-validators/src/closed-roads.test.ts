import { describe, expect, it } from 'vitest'
import { closedRoadsOf, isOldRoadWord, roadsNearWay } from './closed-roads.js'

const bridge = {
  ...{ name: 'Bagasbas bridge', state: 'closed', updatedAt: 5 },
  location: { lat: 14.13, lng: 122.97 },
}

describe('closed roads', () => {
  it('reads what the office saved, and a broken entry hides no other', () => {
    const roads = { a: bridge, b: { name: 'No place' }, c: { ...bridge, name: 'A road' } }
    expect(closedRoadsOf({ roads }).map(({ id }) => id)).toEqual(['c', 'a'])
    expect(closedRoadsOf(undefined)).toEqual([])
  })

  it('finds the ones near the straight way, and not one behind or beside it', () => {
    const from = { lat: 14.1, lng: 122.97 }
    const to = { lat: 14.16, lng: 122.97 }
    const at = (lat: number, lng: number) => ({ location: { lat, lng } })
    const near = at(14.13, 122.973)
    expect(roadsNearWay([near, at(14.13, 122.99), at(14.08, 122.97)], from, to)).toEqual([near])
    expect(roadsNearWay([near], to, to)).toEqual([])
  })

  it('looks wider on a long way: the highway bends 1.6 km off the line to the next town', () => {
    const bridge = { location: { lat: 14.16, lng: 122.985 } }
    const to = { lat: 14.16, lng: 122.97 }
    expect(roadsNearWay([bridge], { lat: 14.09, lng: 122.97 }, { ...to, lat: 14.22 })).toHaveLength(
      1,
    )
    expect(roadsNearWay([bridge], { lat: 14.15, lng: 122.97 }, to)).toEqual([])
  })

  it('is only sure for half a day', () => {
    expect(isOldRoadWord({ updatedAt: 0 }, 11 * 3_600_000)).toBe(false)
    expect(isOldRoadWord({ updatedAt: 0 }, 13 * 3_600_000)).toBe(true)
  })
})
