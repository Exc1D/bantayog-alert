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
  const at = Date.now()
  const value = { val: () => ({ ...place, capturedAt: at }) }
  vi.mocked(get).mockResolvedValue(value as never)
  const { result } = renderHook(() => useWhereabouts(uids, 0))
  expect(result.current).toBeUndefined()
  await act(async () => {
    await Promise.resolve()
  })
  expect(result.current?.get('ana')).toEqual({ ...place, at })
})

it('keeps asking where people are after the line was gone', async () => {
  vi.useFakeTimers()
  const value = { val: () => ({ lat: 14.1, lng: 122.9, capturedAt: Date.now() }) }
  vi.mocked(get)
    .mockReset()
    .mockRejectedValueOnce(new Error('Error: Client is offline.'))
    .mockResolvedValue(value as never)
  const { result } = renderHook(() => useWhereabouts(uids, 0))
  await act(() => vi.advanceTimersByTimeAsync(500))
  // Not known is not the same as not shared.
  expect(result.current).toBeUndefined()
  await act(() => vi.advanceTimersByTimeAsync(2_000))
  expect(result.current?.size).toBe(1)
})

it('takes no for an answer when someone does not share their place', async () => {
  vi.mocked(get).mockReset().mockRejectedValue(new Error('Permission denied'))
  const { result } = renderHook(() => useWhereabouts(uids, 0))
  await act(async () => {
    await Promise.resolve()
  })
  expect(result.current?.size).toBe(0)
})
