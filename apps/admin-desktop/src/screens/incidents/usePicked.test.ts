import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Choice } from '../../lib/incidents'
import { person } from '../../__tests__/office'
import { usePicked } from './usePicked'

vi.mock('../../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))

const choice = (uid: string, change: Partial<Choice> = {}): Choice => ({
  responder: person(uid),
  ...{ code: 'BFP', fits: true, canDoIt: false, local: true, nearest: false },
  ...change,
})
const [ana, ramon] = [choice('ana'), choice('ramon')]
const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

interface Props {
  choices: Choice[]
  located: boolean
  unsent?: string[]
}
const start = (initialProps: Props) =>
  renderHook(({ choices, located, unsent }: Props) => usePicked(choices, located, unsent), {
    initialProps,
  })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it('moves the tick to the nearest however late the distances come', () => {
  const { result, rerender } = start({ choices: [ramon, ana], located: false })
  expect(result.current.picked).toEqual(['ramon'])
  pass(5_000)
  rerender({ choices: [ana, ramon], located: true })
  expect(result.current.picked).toEqual(['ana'])
  // The name on the button has just changed. Whoever was about to press it must see that.
  expect(result.current.paused).toBe(true)
  pass(1_000)
  expect(result.current.paused).toBe(false)
})

it('stays on the same person once the distances are known', () => {
  const { result, rerender } = start({ choices: [ana, ramon], located: true })
  pass(2_000)
  rerender({ choices: [ramon, ana], located: true })
  expect(result.current.picked).toEqual(['ana'])
  rerender({ choices: [ramon], located: true })
  expect(result.current).toMatchObject({ picked: ['ramon'], paused: true })
})

it('lets go of someone who said no meanwhile', () => {
  const { result, rerender } = start({ choices: [ana, ramon], located: true })
  pass(2_000)
  rerender({ choices: [ramon, choice('ana', { before: 'declined' })], located: true })
  expect(result.current.picked).toEqual(['ramon'])
})

it('never moves or holds up what a person ticked', () => {
  const { result, rerender } = start({ choices: [ramon, ana], located: false })
  act(() => {
    result.current.pick(['ramon', 'ana'])
  })
  expect(result.current.paused).toBe(false)
  rerender({ choices: [ana, ramon], located: true })
  expect(result.current).toMatchObject({ picked: ['ramon', 'ana'], paused: false })
})

it('starts from whoever could not be sent just now', () => {
  const { result } = start({ choices: [ana, ramon], located: true, unsent: ['ramon'] })
  expect(result.current.picked).toEqual(['ramon'])
})
