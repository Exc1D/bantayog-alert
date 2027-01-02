import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAlarm } from './useAlarm'

const started = vi.fn()
let state: 'running' | 'suspended'

class FakeAudio {
  currentTime = 0
  destination = {}
  get state() {
    return state
  }
  resume = () => Promise.resolve()
  createOscillator = () => ({
    frequency: { value: 0 },
    connect: (next: unknown) => next,
    start: started,
    stop: vi.fn(),
  })
  createGain = () => ({
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: (next: unknown) => next,
  })
}

// Two notes make one ring.
const rings = () => started.mock.calls.length / 2

describe('useAlarm', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('AudioContext', FakeAudio)
    started.mockClear()
    state = 'running'
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const start = (urgent: string[], arrivals: string[] = []) =>
    renderHook((props) => useAlarm(props.urgent, props.arrivals), {
      initialProps: { urgent, arrivals },
    })

  const wait = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms)
    })
  }

  it('rings again and again until nobody is waiting', () => {
    const { rerender } = start(['i1'])
    expect(rings()).toBe(1)
    wait(16_000)
    expect(rings()).toBe(3)
    rerender({ urgent: [], arrivals: [] })
    wait(60_000)
    expect(rings()).toBe(3)
  })

  it('can be quiet for ten minutes, never for good', () => {
    const { result } = start(['i1'])
    act(() => {
      result.current.quietForAWhile()
    })
    wait(9 * 60_000)
    expect(rings()).toBe(1)
    wait(2 * 60_000)
    expect(rings()).toBeGreaterThan(1)
  })

  it('rings once for something new while it is quiet', () => {
    const { result, rerender } = start(['i1'], ['i1'])
    act(() => {
      result.current.quietForAWhile()
    })
    wait(60_000)
    expect(rings()).toBe(1)
    rerender({ urgent: ['i1', 'i2'], arrivals: ['i1'] })
    expect(rings()).toBe(2)
    wait(60_000)
    expect(rings()).toBe(2)
    rerender({ urgent: ['i1', 'i2'], arrivals: ['i1', 'i3'] })
    expect(rings()).toBe(3)
    // Handled by somebody, and nothing new: still quiet.
    rerender({ urgent: ['i1'], arrivals: ['i1', 'i3'] })
    expect(rings()).toBe(3)
  })

  it('says so when the browser blocks the sound', () => {
    state = 'suspended'
    const { result } = start(['i1'])
    expect(rings()).toBe(0)
    expect(result.current.blocked).toBe(true)
  })

  it('rings once for something new, and not for what was there at the start', () => {
    const { rerender } = start(['x'], ['a'])
    rerender({ urgent: [], arrivals: ['a'] })
    started.mockClear()
    rerender({ urgent: [], arrivals: ['a', 'b'] })
    expect(rings()).toBe(1)
    wait(30_000)
    expect(rings()).toBe(1)
  })
})
