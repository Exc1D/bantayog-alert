import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('../services/citizen-outbox', () => ({ citizenOutbox: { drain: vi.fn() } }))

import { useOutboxDrainer } from './useOutboxDrainer'

afterEach(() => {
  vi.useRealTimers()
})

describe('useOutboxDrainer', () => {
  it('drains on mount, when the network returns, and on a timer', async () => {
    vi.useFakeTimers()
    const drain = vi.fn(() => Promise.resolve())
    const { unmount } = renderHook(() => {
      useOutboxDrainer(drain)
    })
    expect(drain).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(0)
    window.dispatchEvent(new Event('online'))
    expect(drain).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(30_000)
    expect(drain).toHaveBeenCalledTimes(3)

    unmount()
    window.dispatchEvent(new Event('online'))
    expect(drain).toHaveBeenCalledTimes(3)
  })

  it('never overlaps two drains', () => {
    const drain = vi.fn(() => new Promise<void>(() => undefined))
    renderHook(() => {
      useOutboxDrainer(drain)
    })

    window.dispatchEvent(new Event('online'))

    expect(drain).toHaveBeenCalledTimes(1)
  })
})
