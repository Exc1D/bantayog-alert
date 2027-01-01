import { describe, expect, it } from 'vitest'
import { openQuestion, talkOf } from './citizen-talk.js'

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
})
