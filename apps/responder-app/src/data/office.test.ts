import { expect, it, vi } from 'vitest'
import type { Update } from './outbox'

vi.mock('../app/firebase', () => ({ functions: {}, db: {} }))
const { request } = await import('./office')

const ask = (update: Exclude<Update, { kind: 'duty' }>) =>
  request({ update, dispatchId: 'd', id: 'k', uid: 'u', at: 7, heldUntil: 0 })
const base = { dispatchId: 'd', idempotencyKey: 'k' }

it('says each thing to the server action that takes it', () => {
  expect(ask({ kind: 'accept' })).toEqual(['acceptDispatch', base])
  expect(ask({ kind: 'step', to: 'en_route' })).toEqual([
    'advanceDispatch',
    { ...base, to: 'en_route' },
  ])
  expect(ask({ kind: 'finish', summary: 'Done' })).toEqual([
    'advanceDispatch',
    { ...base, to: 'resolved', resolutionSummary: 'Done' },
  ])
  expect(ask({ kind: 'decline', reason: 'Far' })).toEqual([
    'declineDispatch',
    { ...base, declineReason: 'Far' },
  ])
  expect(ask({ kind: 'stop', reason: 'Tree' })).toEqual([
    'markDispatchUnableToComplete',
    { ...base, reason: 'Tree' },
  ])
  expect(ask({ kind: 'backup', reason: 'Boat' })).toEqual([
    'requestBackup',
    { ...base, reason: 'Boat' },
  ])
})

it('sends words with the time they were said, not the time the signal came back', () => {
  expect(ask({ kind: 'say', text: 'Road blocked' })).toEqual([
    'teamSays',
    { ...base, text: 'Road blocked', saidAt: 7 },
  ])
})

it('gives an SOS the job and the time of the press, which tells a new one from a repeat', () => {
  expect(ask({ kind: 'sos' })).toEqual(['triggerSOS', { dispatchId: 'd', pressedAt: 7 }])
  expect(ask({ kind: 'seen', newsAt: 5 })).toEqual([
    'teamSays',
    { ...base, sawNewsAt: 5, saidAt: 7 },
  ])
})

it('answers what everybody was asked', () => {
  const free = { dispatchId: 'none', id: 'k', uid: 'u', at: 7, heldUntil: 0 }
  expect(request({ update: { kind: 'here', callId: 'c', text: 'I am safe' }, ...free })).toEqual([
    ...['answerRollCall', { callId: 'c', text: 'I am safe', saidAt: 7, idempotencyKey: 'k' }],
  ])
})

it("answers for nobody's job, and shows a photo on the job", () => {
  const answer = { kind: 'answer', askId: 'a', words: 'Is it?', text: 'No' } as const
  const data = { askId: 'a', text: 'No', saidAt: 7, idempotencyKey: 'k' }
  const free = { dispatchId: 'none', id: 'k', uid: 'u', at: 7, heldUntil: 0 }
  expect(request({ update: { ...answer, photoUploadId: 'p' }, ...free })).toEqual([
    ...['answerAsk', { ...data, photoUploadId: 'p' }],
  ])
  expect(ask({ kind: 'photo', photoUploadId: 'p' })).toEqual([
    ...['teamSays', { ...base, photoUploadId: 'p', saidAt: 7 }],
  ])
})
