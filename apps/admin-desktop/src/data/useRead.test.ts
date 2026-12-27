import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useRead } from './useRead'

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
})
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

it('asks again until there is an answer, and does not call that “none”', async () => {
  const read = vi.fn<() => Promise<string>>()
  read.mockRejectedValueOnce(new Error('the client is offline')).mockResolvedValue('0917')
  const { result } = renderHook(() => useRead('a', read))
  expect(result.current).toEqual({ value: undefined, refused: false, failing: false })
  await pass(0)
  expect(result.current).toEqual({ value: undefined, refused: false, failing: true })
  await pass(5_000)
  expect(result.current).toEqual({ value: '0917', refused: false, failing: false })
  await pass(60_000)
  expect(read).toHaveBeenCalledTimes(2)
})

it.each(['permission-denied', 'storage/unauthorized'])(
  'takes no for an answer: %s',
  async (code) => {
    const no = Object.assign(new Error('no'), { code })
    const read = vi.fn(() => Promise.reject(no))
    const { result } = renderHook(() => useRead('a', read))
    await pass(60_000)
    expect(result.current.refused).toBe(true)
    expect(read).toHaveBeenCalledOnce()
  },
)

it('never shows one answer under another name, and reads nothing without one', async () => {
  const read = vi.fn(() => Promise.resolve('0917'))
  let key: string | null = 'a'
  const { result, rerender } = renderHook(() => useRead(key, read))
  await pass(0)
  expect(result.current.value).toBe('0917')
  key = null
  rerender()
  expect(result.current.value).toBeUndefined()
  expect(read).toHaveBeenCalledOnce()
})
