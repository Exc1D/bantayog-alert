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
    expect(groups[0]).toMatchObject({ voices: 2, barangays: ['Bagasbas', 'Lag-on'] })
  })

  it('keeps the words on the card when a newer one-tap post agrees', () => {
    const groups = groupPosts([
      post({ id: 'b', authorUid: 'ben', body: 'Flooding', createdAt: 9 }),
      post({}),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ lead: { id: 'a' }, voices: 2, latestAt: 9 })
  })

  it('counts neighbors once, on their newest card only', () => {
    const groups = groupPosts([
      post({}),
      post({ id: 'b', authorUid: 'ben', body: 'Rising fast.' }),
      post({ id: 'c', body: 'It started an hour ago.' }),
    ])
    expect(groups.map(({ voices }) => voices)).toEqual([2, 1, 1])
  })

  it('leaves a post the office called untrue alone, also when it was one tap', () => {
    const verdict = { isTrue: false, words: 'It is dry.', office: 'Daet MDRRMO', at: 9 }
    const groups = groupPosts([
      post({}),
      post({ id: 'b', authorUid: 'ben', body: 'Baha', verdict }),
    ])
    expect(groups.map(({ lead, voices }) => [lead.id, voices])).toEqual([
      ['a', 1],
      ['b', 1],
    ])
  })

  it('never folds away someone who needs help, or another town', () => {
    const groups = groupPosts([
      post({ condition: 'needs_help', body: 'Needs help' }),
      post({ id: 'b', authorUid: 'ben', condition: 'needs_help', body: 'Needs help' }),
      post({ id: 'c', body: 'Flooding' }),
      post({ id: 'd', body: 'Flooding', municipalityId: 'basud' }),
    ])
    expect(groups.map(({ lead }) => lead.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})

it('reads a condition of a newer app version as plain words', () => {
  expect(ownWords(post({ condition: 'tornado' as never, body: 'A twister!' }))).toBe('A twister!')
})
