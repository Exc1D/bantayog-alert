import { expect, it } from 'vitest'
import {
  heardFrom,
  isFresh,
  isPhotoComing,
  isPhotoLate,
  isUnanswered,
  toAsk,
  toPhotos,
} from './asks'

const doc = { id: 'a', words: 'Is the road open?', at: 1_000, reportId: 'r1' }
const answered = (text: string, more = {}) =>
  toAsk({ ...doc, answer: { text, at: 2_000, ...more } })!

it('reads a question and its answer, and nothing that is broken', () => {
  expect(toAsk(doc)).toEqual({ id: 'a', words: doc.words, at: 1_000, incidentId: 'r1' })
  expect(answered('No').answer).toEqual({ text: 'No', at: 2_000, gotAt: 2_000, hasPhoto: false })
  expect(toAsk({ words: 'x' })).toBeUndefined()
  expect(toAsk(undefined)).toBeUndefined()
  expect(toPhotos([{ id: 'p', reportId: 'r1', at: 5 }, null])).toEqual([
    { id: 'p', incidentId: 'r1', at: 5 },
  ])
})

it('says when to stop waiting and call', () => {
  const ask = toAsk(doc)!
  expect(isUnanswered(ask, 60_000)).toBe(false)
  expect(isUnanswered(ask, 200_000)).toBe(true)
  expect(isUnanswered(answered('OK, doing it'), 900_000)).toBe(false)
  expect(isFresh(ask, 200_000)).toBe(true)
  expect(isFresh(ask, 9_000_000)).toBe(false)
})

it('knows that a photo is still on its way', () => {
  const ask = answered('A photo', { hasPhoto: true })
  const old = { id: 'old', incidentId: 'r1', at: 500 }
  expect(isPhotoComing(ask, [old])).toBe(true)
  expect(isPhotoComing(ask, [old, { ...old, at: 3_000 }])).toBe(false)
  expect(isPhotoComing(answered('No'), [])).toBe(false)
  // The words can have waited for signal. The time for the photo starts when they get here.
  const slow = answered('A photo', { hasPhoto: true, gotAt: 500_000 })
  expect(isPhotoLate(slow, [], 600_000)).toBe(false)
  expect(isPhotoLate(slow, [], 700_000)).toBe(true)
  expect(isPhotoLate(slow, [{ ...old, at: 3_000 }], 700_000)).toBe(false)
})

it('tells what came in, in one line', () => {
  const photos = [{ id: 'p', incidentId: 'r2', at: 5 }]
  expect(heardFrom({ name: 'Ben', ask: answered('No'), photos })).toEqual([
    { key: 'a:No', words: 'Ben: “Is the road open?” No', spot: 'a', incidentId: 'r1' },
    { key: 'p', words: 'Ben sent a photo.', spot: 'p', incidentId: 'r2' },
  ])
  expect(heardFrom({ name: 'Ben', ask: toAsk(doc), photos: [] })).toEqual([])
  const job = { name: 'Ben', photos: [], incidentId: 'r1', dispatchId: 'd1' }
  expect(heardFrom({ ...job, camera: { on: true, at: 7 } })).toEqual([
    {
      ...{ key: 'camera:d1:7', spot: 'camera-d1', incidentId: 'r1' },
      words: 'Ben turned the camera on.',
    },
  ])
  expect(heardFrom({ ...job, camera: { on: false, at: 8 } })).toEqual([])
})
