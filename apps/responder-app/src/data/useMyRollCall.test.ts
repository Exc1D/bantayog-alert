import { renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const phone = vi.hoisted<{ say: (data: object, fromCache: boolean) => void }>(() => ({
  say: () => undefined,
}))
vi.mock('../app/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: () => ({}),
  onSnapshot: (_: unknown, next: (snapshot: object) => void) => {
    phone.say = (data, fromCache) => {
      next({ data: () => data, metadata: { fromCache } })
    }
    return () => undefined
  },
}))

import { useMyRollCall } from './useMyRollCall'

const at = Date.now()
const safeCall = {
  ...{ id: 'c1', kind: 'safe', words: '', office: 'Daet MDRRMO', at },
  answer: { text: 'I need help', at, gotAt: at },
}
const mine: never[] = []
const open = () => renderHook(() => useMyRollCall('ana', true, mine))

beforeEach(() => {
  localStorage.clear()
})

it('keeps a call for help on a phone that opens again without a line', () => {
  const before = open()
  phone.say({ municipalityId: 'daet', safeCall }, false)
  before.rerender()
  expect(before.result.current?.state).toBe('help')
  before.unmount()

  const after = open()
  expect(after.result.current).toMatchObject({ state: 'help', townId: 'daet' })
  // Only what the tracking wrote a moment ago.
  phone.say({ lastTelemetryAt: at }, true)
  after.rerender()
  expect(after.result.current?.state).toBe('help')
})

it('keeps a question that nobody has answered yet, and who asks for work', () => {
  const comeCall = { id: 'c2', kind: 'come', words: '', office: 'Daet MDRRMO', at }
  const before = open()
  phone.say({ municipalityId: 'daet', comeCall }, false)
  before.unmount()
  expect(open().result.current).toMatchObject({ state: 'asked', kind: 'come' })
})
