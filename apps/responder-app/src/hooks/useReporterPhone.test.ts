import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const mockOnSnapshot = vi.hoisted(() => vi.fn())

vi.mock('../app/firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, path: string, id: string) => `${path}/${id}`,
  onSnapshot: mockOnSnapshot,
}))

import { useReporterPhone } from './useReporterPhone'

type Next = (snap: { data: () => unknown }) => void
const unsubscribe = vi.fn()

/** The callbacks the hook passed for its nth listener. */
function listener(n: number) {
  const call = mockOnSnapshot.mock.calls[n] as [string, Next, (err: Error) => void]
  return { path: call[0], next: call[1], fail: call[2] }
}

describe('useReporterPhone', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockOnSnapshot.mockReturnValue(unsubscribe)
  })

  it('reads the number for the dispatch, and drops it once erased', () => {
    const { result } = renderHook(() => useReporterPhone('d-1'))
    expect(listener(0).path).toBe('dispatch_contacts/d-1')

    act(() => {
      listener(0).next({ data: () => ({ phone: '+639171234567' }) })
    })
    expect(result.current).toBe('+639171234567')

    act(() => {
      listener(0).next({ data: () => ({ phone: null }) })
    })
    expect(result.current).toBeNull()
  })

  it('reads nothing without a dispatch', () => {
    const { result } = renderHook(() => useReporterPhone(undefined))
    expect(result.current).toBeNull()
    expect(mockOnSnapshot).not.toHaveBeenCalled()
  })

  it("never shows the previous dispatch's number", () => {
    const { result, rerender } = renderHook(({ id }) => useReporterPhone(id), {
      initialProps: { id: 'd-1' },
    })
    act(() => {
      listener(0).next({ data: () => ({ phone: '+639171234567' }) })
    })
    rerender({ id: 'd-2' })
    expect(result.current).toBeNull()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('shows no number when it may not be read', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { result } = renderHook(() => useReporterPhone('d-1'))
    act(() => {
      listener(0).next({ data: () => ({ phone: '+639171234567' }) })
      listener(0).fail(new Error('permission-denied'))
    })
    expect(result.current).toBeNull()
    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })
})
