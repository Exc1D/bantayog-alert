import { beforeEach, expect, it } from 'vitest'
import type { Saved } from '../data/outbox'
import { rememberClosed, rememberPressed, SAFE, saidSafe, sosState } from './sos'

const sos = (more: Partial<Saved> = {}): Saved => ({
  ...{ id: 's', uid: 'u', dispatchId: 'j', update: { kind: 'sos' }, at: 1, heldUntil: 0 },
  ...more,
})
const job = { id: 'j', waiting: [] as Saved[], refused: [] as Saved[] }

beforeEach(() => {
  localStorage.clear()
})

it('is answered only when the office says so', () => {
  rememberPressed(job)
  expect(sosState({ ...job, waiting: [sos()] })).toBe('sending')
  // It got there, and the job on the screen is a moment older than that.
  expect(sosState(job)).toBe('open')
  expect(sosState({ ...job, sosAt: 5 })).toBe('open')
  const answered = { ...job, sosAnsweredAt: 9 }
  expect(sosState(answered)).toBe('answered')
  rememberClosed(answered)
  expect(sosState(answered)).toBe('none')
})

it('says so when the office did not take it', () => {
  rememberPressed(job)
  expect(sosState({ ...job, refused: [sos({ isRefused: true })] })).toBe('refused')
})

it('does not take the answer to the first SOS for an answer to the second', () => {
  const again = { ...job, sosAnsweredAt: 9 }
  rememberClosed(again)
  rememberPressed(again)
  expect(sosState(again)).toBe('open')
  expect(sosState({ ...again, sosAnsweredAt: 20 })).toBe('answered')
})

it('goes by the clock of the phone, also when that clock is wrong', () => {
  // 20 seconds behind the server, which wrote down both.
  const slow = { ...job, sosAt: 100, sosPressedAt: 80 }
  expect(saidSafe({ ...slow, says: { text: SAFE, at: 85 } })).toBe(true)
  expect(saidSafe({ ...slow, says: { text: SAFE, at: 70 } })).toBe(false)
})

it('is not sent yet when they press again after "I am safe", though the first is open', () => {
  const safe = { ...job, sosAt: 5, says: { text: SAFE, at: 6 } }
  expect(saidSafe(safe)).toBe(true)
  const again = sos({ update: { kind: 'sos', isAgain: true } })
  expect(sosState({ ...safe, waiting: [again] })).toBe('sending')
  expect(sosState({ ...safe, refused: [{ ...again, isRefused: true }] })).toBe('refused')
  // The office has the new one: the old "I am safe" does not count any more.
  expect(saidSafe({ ...safe, sosAt: 8 })).toBe(false)
})
