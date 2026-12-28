import { act, renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useLiveQuery } from './useLiveQuery'

type Next = (snapshot: unknown) => void
const listener = vi.hoisted(() => ({
  next: undefined as Next | undefined,
  fail: undefined as ((err: Error) => void) | undefined,
}))
vi.mock('firebase/firestore', () => ({
  onSnapshot: (_query: unknown, _options: unknown, next: Next, fail: (err: Error) => void) => {
    Object.assign(listener, { next, fail })
    return () => undefined
  },
}))

const say = (ids: string[], fromCache: boolean) => {
  act(() => {
    listener.next?.({ metadata: { fromCache }, docs: ids.map((id) => ({ id, data: () => ({}) })) })
  })
}
const start = () =>
  renderHook(() =>
    useLiveQuery(
      'reports',
      () => ({}) as never,
      (id) => id,
    ),
  )

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

it('does not take an empty memory for an answer', () => {
  const { result } = start()
  say([], true)
  expect(result.current).toMatchObject({ ready: false, items: [] })
  say([], false)
  expect(result.current).toMatchObject({ ready: true, items: [], cached: false })
})

it('keeps what it knew when the line is gone, and says so', () => {
  const { result } = start()
  say(['a'], false)
  say(['a'], true)
  expect(result.current).toMatchObject({ ready: true, items: ['a'], cached: true })
  act(() => {
    listener.fail?.(new Error('refused'))
  })
  expect(result.current).toMatchObject({ ready: true, items: ['a'], failed: true })
})

it('is not ready when the server refused the first question', () => {
  const { result } = start()
  act(() => {
    listener.fail?.(new Error('refused'))
  })
  expect(result.current).toMatchObject({ ready: false, failed: true })
})
