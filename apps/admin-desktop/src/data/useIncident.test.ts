import { act, renderHook } from '@testing-library/react'
import { get } from 'firebase/database'
import { afterEach, expect, it, vi } from 'vitest'
import { useWhereabouts } from './useIncident'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))
vi.mock('firebase/database', () => ({ get: vi.fn(), ref: vi.fn() }))

afterEach(() => {
  vi.useRealTimers()
})
const uids = ['ana']

it('says whether it knows where people are', async () => {
  const place = { lat: 14.1, lng: 122.9 }
  const value = { val: () => ({ ...place, capturedAt: Date.now() }) }
  vi.mocked(get).mockResolvedValue(value as never)
  const { result } = renderHook(() => useWhereabouts(uids, 0))
  expect(result.current).toBeUndefined()
  await act(async () => {
    await Promise.resolve()
  })
  expect(result.current?.get('ana')).toEqual(place)
})

it('stops waiting for a line that does not answer', () => {
  vi.useFakeTimers()
  vi.mocked(get).mockReturnValue(new Promise(() => undefined))
  const { result } = renderHook(() => useWhereabouts(uids, 0))
  act(() => {
    vi.advanceTimersByTime(7_000)
  })
  expect(result.current).toBeUndefined()
  act(() => {
    vi.advanceTimersByTime(1_500)
  })
  expect(result.current?.size).toBe(0)
})
