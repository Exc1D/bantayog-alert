import '@testing-library/jest-dom/vitest'
import { beforeEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen } from '@testing-library/react'

interface Fake {
  record: Record<string, unknown>
  saved: Mock<(data: Record<string, unknown>) => Promise<void>>
}
const fake = vi.hoisted<Fake>(() => ({ record: {}, saved: vi.fn() }))
vi.mock('../app/firebase', () => ({ db: {} }))
vi.mock('./Jobs', () => ({ useJobs: () => ({ line: 'live' }) }))
vi.mock('../services/push-client', () => ({
  askPermission: vi.fn(),
  pushPermission: () => Promise.resolve('granted'),
  pushToken: () => Promise.resolve('phone-1'),
}))
vi.mock('firebase/firestore', () => ({
  doc: () => ({}),
  getDoc: () => Promise.resolve({ data: () => fake.record }),
  arrayUnion: (one: string) => [one],
  serverTimestamp: () => 'now',
  updateDoc: (_: unknown, data: Record<string, unknown>) => fake.saved(data),
}))

import { ReachProvider, useReach } from './Reach'

const State = () => <p>{useReach().state}</p>
const open = async () => {
  render(
    <ReachProvider uid="r1">
      <State />
    </ReachProvider>,
  )
  expect(await screen.findByText('yes')).toBeInTheDocument()
  return fake.saved.mock.calls[0]?.[0]
}

beforeEach(() => {
  localStorage.clear()
  fake.saved.mockReset().mockResolvedValue(undefined)
})

it('adds the reason that the rules ask for, when an old record has none', async () => {
  fake.record = { availabilityStatus: 'off_duty' }
  expect(await open()).toMatchObject({ fcmTokens: ['phone-1'], availabilityReason: 'Off duty' })
})

it.each([
  { availabilityStatus: 'available', availabilityReason: null },
  { availabilityStatus: 'on_break', availabilityReason: 'On a break' },
])('leaves what they said alone: $availabilityStatus', async (record) => {
  fake.record = record
  expect(await open()).not.toHaveProperty('availabilityReason')
})
