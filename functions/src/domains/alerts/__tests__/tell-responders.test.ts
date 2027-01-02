import { beforeEach, expect, it, vi } from 'vitest'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

const send = vi.hoisted(() => vi.fn(() => Promise.resolve({ warnings: [] })))
vi.mock('../../ops/fcm-send.js', () => ({ sendFcmToResponder: send }))

import { tellResponders } from '../tell-responders.js'

const db = adminTestDb('tell-responders-test')
const words = (language: 'en' | 'fil') => ({ title: `title ${language}`, body: 'Go up.' })
const tell = (hazardType: string, townIds = ['daet'], isOver = false) =>
  tellResponders(db, { townIds, hazardType, alertId: 'a1', isOver, words })
const rung = () =>
  (send.mock.calls as unknown as [{ uid: string }][]).map(([{ uid }]) => uid).sort()

beforeEach(async () => {
  send.mockClear()
  await db.recursiveDelete(db.collection('responders'))
  const people = {
    ready: { availabilityStatus: 'available' },
    asleep: { availabilityStatus: 'off_duty' },
    paused: { availabilityStatus: 'available', accountStatus: 'suspended' },
    inLabo: { availabilityStatus: 'available', municipalityId: 'labo' },
  }
  await Promise.all(
    Object.entries(people).map(([uid, person]) =>
      db
        .collection('responders')
        .doc(uid)
        .set({
          ...{ municipalityId: 'daet', accountStatus: 'active' },
          ...person,
        }),
    ),
  )
})

it('rings everybody of the town in an emergency, also who is off duty', async () => {
  await tell('tsunami_warning')
  expect(rung()).toEqual(['asleep', 'ready'])
  expect(send).toHaveBeenCalledWith({
    ...{ uid: 'ready', title: 'title en', body: 'Go up.', isCalm: false },
    fil: { title: 'title fil', body: 'Go up.' },
    data: { kind: 'warning', alertId: 'a1' },
  })
})

it('tells other news only to whoever is ready, without the sound of a call', async () => {
  await tell('class_suspension')
  expect(rung()).toEqual(['ready'])
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ isCalm: true, data: { kind: 'notice', alertId: 'a1' } }),
  )
})

it('wakes nobody to say that an emergency is over', async () => {
  await tell('tsunami_warning', ['daet'], true)
  expect(rung()).toEqual(['asleep', 'ready'])
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ isCalm: true, data: { kind: 'notice', alertId: 'a1' } }),
  )
})

it('reaches every town when the warning names none', async () => {
  await tell('tsunami_warning', [])
  expect(rung()).toEqual(['asleep', 'inLabo', 'ready'])
})

it('never stops the warning itself', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  send.mockRejectedValueOnce(new Error('offline'))
  await expect(tell('tsunami_warning')).resolves.toBeUndefined()
})
