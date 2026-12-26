import { describe, expect, it } from 'vitest'
import type { SituationUpdate } from '../../services/situation-updates.js'
import { groupPosts, ownWords } from './group-posts.js'

function post(part: Partial<SituationUpdate>): SituationUpdate {
  return {
    id: 'a',
    authorUid: 'ana',
    municipalityId: 'daet',
    municipalityLabel: 'Daet',
    barangayLabel: 'Bagasbas',
    hazardType: 'flood',
    condition: 'flooding',
    body: 'Knee deep here.',
    createdAt: 1,
    ...part,
  } as SituationUpdate
}

describe('groupPosts', () => {
  it('adds a one-tap post to the newest post that says the same', () => {
    const groups = groupPosts([
      post({}),
      post({ id: 'b', authorUid: 'ben', barangayLabel: 'Lag-on', body: 'Baha' }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      ids: ['a', 'b'],
      voices: 2,
      barangays: ['Bagasbas', 'Lag-on'],
    })
  })

  it('counts neighbors once, on their newest card only', () => {
    const groups = groupPosts([
      post({}),
      post({ id: 'b', authorUid: 'ben', body: 'Rising fast.' }),
      post({ id: 'c', body: 'It started an hour ago.' }),
    ])
    expect(groups.map(({ voices }) => voices)).toEqual([2, 1, 1])
  })

  it('never folds away someone who needs help, or another town', () => {
    const groups = groupPosts([
      post({ condition: 'needs_help', body: 'Needs help' }),
      post({ id: 'b', authorUid: 'ben', condition: 'needs_help', body: 'Needs help' }),
      post({ id: 'c', body: 'Flooding' }),
      post({ id: 'd', body: 'Flooding', municipalityId: 'basud' }),
    ])
    expect(groups.map(({ ids }) => ids)).toEqual([['a'], ['b'], ['c'], ['d']])
  })
})

it('reads a condition of a newer app version as plain words', () => {
  expect(ownWords(post({ condition: 'tornado' as never, body: 'A twister!' }))).toBe('A twister!')
})
