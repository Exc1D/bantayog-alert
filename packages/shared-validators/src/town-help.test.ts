import { describe, expect, it } from 'vitest'
import { sheltersOf, townNumbersOf } from './town-help'

describe('what a town says about help', () => {
  it('lists the places people can go to now before the ones that are full or not open', () => {
    const shelters = {
      a: { name: 'Gym', state: 'ready', updatedAt: 1 },
      b: { name: 'School', state: 'full', updatedAt: 2 },
      c: { name: 'Church', state: 'open', updatedAt: 3, location: { lat: 14.1, lng: 122.9 } },
    }
    expect(sheltersOf({ shelters }).map(({ id }) => id)).toEqual(['c', 'b', 'a'])
  })

  it('leaves out a broken entry and keeps the others', () => {
    const numbers = {
      a: { name: 'Police', phone: '(054) 440-1111', updatedAt: 1 },
      b: { name: 'Fire', phone: 'ask the guard', updatedAt: 1 },
      c: 'gone',
    }
    expect(townNumbersOf({ numbers })).toEqual([{ id: 'a', ...numbers.a }])
  })

  it('knows nothing of a town without them', () => {
    expect(sheltersOf(undefined)).toEqual([])
    expect(townNumbersOf({ numbers: null })).toEqual([])
  })
})
