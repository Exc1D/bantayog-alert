import { describe, expect, it } from 'vitest'
import { openQuestion, saidDanger, talkOf, unreadOf } from './citizen-talk.js'

const ask = { id: 'a', from: 'office', words: 'Is anybody hurt?', at: 1, kind: 'yes_no' }
const told = { id: 'b', from: 'office', words: 'We are on it.', at: 2, kind: 'tell' }
const answer = { id: 'c', from: 'citizen', words: 'Yes', at: 3, kind: 'words' }

describe('what the office and the citizen wrote', () => {
  it('is read oldest first, without what is not a message', () => {
    expect(talkOf([answer, null, { id: 'x' }, ask]).map(({ id }) => id)).toEqual(['a', 'c'])
    expect(talkOf(undefined)).toEqual([])
  })

  it('does not trust a ready question it does not know', () => {
    expect(talkOf([{ ...ask, ready: 'toString' }])[0]).not.toHaveProperty('ready')
    expect(talkOf([{ ...ask, ready: 'hurt' }])[0]?.ready).toBe('hurt')
  })

  it('has an open question until the citizen writes', () => {
    expect(openQuestion(talkOf([ask]))?.id).toBe('a')
    expect(openQuestion(talkOf([ask, told]))?.id).toBe('a')
    expect(openQuestion(talkOf([ask, answer]))).toBeUndefined()
    expect(openQuestion(talkOf([told]))).toBeUndefined()
  })

  it('knows what the office has not read', () => {
    const more = { ...answer, id: 'd', at: 4 }
    expect(unreadOf(talkOf([ask, answer, more]))).toHaveLength(2)
    expect(unreadOf(talkOf([ask, answer, more]), 3).map(({ id }) => id)).toEqual(['d'])
    expect(unreadOf(talkOf([answer, more, { ...told, at: 5 }]))).toEqual([])
  })

  it('never takes a message to everybody for an answer', () => {
    const toAll = { ...told, id: 'all', at: 9, toAll: true, ready: 'listed' }
    expect(unreadOf(talkOf([ask, answer, toAll]))).toHaveLength(1)
    expect(saidDanger(talkOf([{ ...ask, ready: 'hurt' }, answer, toAll]))).toBe(true)
  })

  it('knows that somebody is in danger until the office writes again', () => {
    const hurt = { ...ask, ready: 'hurt' }
    const later = { ...answer, id: 'd', words: 'He is bleeding', at: 4 }
    expect(saidDanger(talkOf([hurt, told, answer, later]))).toBe(true)
    expect(saidDanger(talkOf([hurt, answer, { ...told, at: 5 }]))).toBe(false)
    expect(saidDanger(talkOf([hurt, { ...answer, words: 'No' }]))).toBe(false)
    expect(
      saidDanger(
        talkOf([
          { ...ask, ready: 'safe' },
          { ...answer, words: 'No' },
        ]),
      ),
    ).toBe(true)
    expect(saidDanger(talkOf([hurt]))).toBe(false)
  })
})
