import { beforeEach, expect, it } from 'vitest'
import type { Saved } from '../data/outbox'
import { rememberClosed, rememberPressed, sosState } from './sos'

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
