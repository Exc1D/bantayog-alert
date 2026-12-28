import { beforeEach, expect, it } from 'vitest'
import { needsAnswer, rememberAnswer, toAsk, withAnswer } from './ask'
import { updateText } from '../lib/words'
import type { Saved } from './outbox'

const doc = { id: 'a1', kind: 'yes_no', words: 'Is the road open?', at: 5 }
const ask = toAsk(doc)!
const said = (askId: string, text: string): Saved => ({
  ...{ id: 's', uid: 'u', dispatchId: 'j', at: 9, heldUntil: 0 },
  update: { kind: 'answer', askId, words: ask.words, text },
})

beforeEach(() => {
  localStorage.clear()
})

it('can be answered even when a newer server asks in a way this app does not know', () => {
  expect(toAsk({ ...doc, kind: 'smell' })?.kind).toBe('yes_no')
  expect(toAsk({ id: 'a1' })).toBeUndefined()
  expect(toAsk(undefined)).toBeUndefined()
})

it('is answered by their own word, before the office has it', () => {
  expect(needsAnswer(withAnswer(ask, 'j', []))).toBe(true)
  const now = withAnswer(ask, 'j', [said('a1', 'No')])
  expect(now).toMatchObject({ said: 'No' })
  expect(now.answer).toBeUndefined()
  expect(needsAnswer(now)).toBe(false)
  expect(needsAnswer(withAnswer(ask, 'j', [said('another', 'No')]))).toBe(true)
})

it('does not ask again while the server has the answer and this phone does not show it', () => {
  rememberAnswer('j', { kind: 'answer', askId: 'a1', words: '', text: 'No' }, 9)
  expect(withAnswer(ask, 'j', []).answer).toEqual({ text: 'No', at: 9 })
  expect(needsAnswer(withAnswer({ ...ask, id: 'a2' }, 'j', []))).toBe(true)
})

it('stays open while they are doing it', () => {
  const doing = toAsk({ ...doc, kind: 'task', answer: { text: 'OK, doing it', at: 6 } })!
  expect(needsAnswer(withAnswer(doing, 'j', []))).toBe(true)
  expect(needsAnswer(withAnswer(doing, 'j', [said('a1', 'Done')]))).toBe(false)
})

it('reads back the answer first, because the end is cut off where there is little room', () => {
  expect(updateText(said('a1', 'No').update)).toBe('No (Is the road open?)')
})
