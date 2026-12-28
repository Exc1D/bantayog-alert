import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLine } from './useLine'

const net = vi.hoisted(() => ({
  disableNetwork: vi.fn(() => Promise.resolve()),
  enableNetwork: vi.fn(() => Promise.resolve()),
}))
vi.mock('firebase/firestore', () => net)
vi.mock('../app/firebase', () => ({ db: {}, FIRESTORE_URL: 'https://firestore.example/' }))

const answers = vi.fn<() => Promise<unknown>>()
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  answers.mockResolvedValue({})
  vi.stubGlobal('fetch', answers)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const start = (cached = false, active = true) =>
  renderHook((props) => useLine(props), { initialProps: { cached, active } })

describe('the line to the server', () => {
  it('notices a dead line within a minute, though the browser says it is online', async () => {
    const { result } = start()
    await wait(1_000)
    expect(result.current.down).toBe(false)
    const { heardAt } = result.current
    // A dead line gives no error: the question just hangs.
    answers.mockImplementation(() => new Promise(() => undefined))
    await wait(60_000)
    expect(result.current.down).toBe(true)
    expect(result.current.heardAt).toBe(heardAt)
  })

  it('listens again when the line is back, and only then calls it good', async () => {
    const { result, rerender } = start()
    answers.mockRejectedValue(new TypeError('Failed to fetch'))
    await wait(60_000)
    expect(result.current.down).toBe(true)
    const { heardAt } = result.current
    answers.mockResolvedValue({})
    await vi.waitFor(async () => {
      await wait(500)
      expect(net.enableNetwork).toHaveBeenCalled()
    })
    // Firestore says so itself while it starts again.
    rerender({ cached: true, active: true })
    await wait(20_000)
    expect(net.enableNetwork).toHaveBeenCalledTimes(1)
    // The server answers, but what was missed has not arrived yet.
    expect(result.current).toMatchObject({ down: true, heardAt })
    rerender({ cached: false, active: true })
    await wait(100)
    expect(result.current.down).toBe(false)
    expect(result.current.heardAt).toBeGreaterThan(heardAt)
  })

  it('does not shout about a dip of a second', async () => {
    const { result, rerender } = start()
    await wait(100)
    rerender({ cached: true, active: true })
    await wait(1_000)
    expect(result.current.down).toBe(false)
    rerender({ cached: false, active: true })
    await wait(10_000)
    expect(result.current.down).toBe(false)
    rerender({ cached: true, active: true })
    await wait(4_000)
    expect(result.current.down).toBe(true)
  })

  it('leaves the first loading alone, so a slow line can finish it', async () => {
    answers.mockRejectedValue(new TypeError('Failed to fetch'))
    start(false, false)
    await wait(120_000)
    expect(answers).not.toHaveBeenCalled()
    expect(net.disableNetwork).not.toHaveBeenCalled()
  })

  it('starts listening again after the computer slept', async () => {
    start()
    await wait(1_000)
    vi.setSystemTime(Date.now() + 60 * 60_000)
    await wait(31_000)
    expect(net.enableNetwork).toHaveBeenCalledTimes(1)
  })
})
