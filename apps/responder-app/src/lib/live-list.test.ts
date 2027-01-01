import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Query } from 'firebase/firestore'

type Answer = (snap: { docs: unknown[]; metadata: { fromCache: boolean } }) => void
const listen = vi.hoisted(() => vi.fn())
vi.mock('firebase/firestore', () => ({ onSnapshot: listen }))

import { useLiveList } from './live-list'

const toQuery = () => ({}) as Query
const toItem = (id: string) => id
let answer: Answer
const say = (ids: string[], fromCache: boolean) => {
  act(() => {
    answer({ docs: ids.map((id) => ({ id, data: () => ({}) })), metadata: { fromCache } })
  })
}
const open = () => renderHook(() => useLiveList('test', toQuery, toItem)).result

beforeEach(() => {
  localStorage.clear()
  listen.mockImplementation((_query, _options, next: Answer) => {
    answer = next
    return vi.fn()
  })
})

it('does not read an empty answer without a line as "there is none"', () => {
  const list = open()
  say([], true)
  expect(list.current).toMatchObject({ items: [], isUnknown: true, savedAt: null })
  say([], false)
  expect(list.current).toMatchObject({ items: [], isUnknown: false, savedAt: null })
})

it('keeps the last list for when the app opens without signal, and says how old it is', () => {
  open()
  say(['order'], false)
  const again = open()
  say([], true)
  expect(again.current.items).toEqual(['order'])
  expect(again.current.savedAt).toEqual(expect.any(Number))
  say(['order'], false)
  expect(again.current.savedAt).toBeNull()
})
