import { beforeEach, expect, it, vi } from 'vitest'
import { adminTestDb } from '../../../__tests__/helpers/admin-test-db.js'

const fakes = vi.hoisted(() => ({
  send: vi.fn(() => Promise.resolve({ warnings: [] })),
  places: vi.fn<(path: string) => unknown>(() => null),
}))
vi.mock('../fcm-send.js', () => ({ sendFcmToResponder: fakes.send }))
vi.mock('../../../admin-init.js', () => ({
  rtdb: {
    ref: (path: string) => ({ get: () => Promise.resolve({ val: () => fakes.places(path) }) }),
  },
}))

import { tellTeamsOfRoad } from '../tell-of-road.js'

const NOW = 1_800_000_000_000
const db = adminTestDb('tell-of-road-test')
const bridge = { name: 'San Felipe bridge', location: { lat: 14.15, lng: 122.95 } }
const closed = { ...bridge, state: 'closed' as const }
const team = (uid: string, status: string, lat: number) =>
  db.doc('dispatches/' + uid).set({
    ...{ status, reportId: 'r-' + uid, assignedTo: { uid } },
    incident: { location: { lat, lng: 122.95 } },
  })
const told = () => fakes.send.mock.calls.map((call: unknown[]) => (call[0] as { uid: string }).uid)

beforeEach(async () => {
  vi.clearAllMocks()
  const { docs } = await db.collection('dispatches').get()
  await Promise.all(docs.map((doc) => doc.ref.delete()))
})

it('tells only a team that still has the road before it', async () => {
  // From south of the bridge to north of it, whatever town that is.
  fakes.places.mockReturnValue({ lat: 14.1, lng: 122.95, capturedAt: NOW - 60_000 })
  await team('driving', 'en_route', 14.2)
  await team('leaving', 'accepted', 14.2)
  await team('elsewhere', 'en_route', 14.05)
  await team('there', 'on_scene', 14.2)
  await team('asked', 'pending', 14.2)

  await tellTeamsOfRoad(db, closed, NOW)

  expect(told().sort()).toEqual(['driving', 'leaving'])
  expect(fakes.send).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'San Felipe bridge is closed',
      data: {
        kind: 'news',
        dispatchId: 'driving',
        reportId: 'r-driving',
        road: 'San Felipe bridge',
      },
    }),
  )
})

it('goes by the place of the job when nobody knows where the team is now', async () => {
  fakes.places.mockReturnValue({ lat: 14.1, lng: 122.95, capturedAt: NOW - 3_600_000 })
  await team('near', 'en_route', 14.151)
  await team('far', 'en_route', 14.2)
  await tellTeamsOfRoad(db, closed, NOW)
  expect(told()).toEqual(['near'])
})

it('never makes closing the road fail', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  fakes.places.mockImplementation(() => {
    throw new Error('no line')
  })
  await team('driving', 'en_route', 14.2)
  await expect(tellTeamsOfRoad(db, closed, NOW)).resolves.toBeUndefined()
})
