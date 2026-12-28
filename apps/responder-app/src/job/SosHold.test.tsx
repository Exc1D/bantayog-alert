import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Job } from '../data/job'

const jobs = vi.hoisted(() => ({ open: [], callForHelp: vi.fn() }))
vi.mock('../data/Jobs', () => ({ useJobs: () => jobs }))

const { SosButton } = await import('./SosButton')
const { SosHoldProvider } = await import('./SosHold')

const FINGER = { pointerId: 1, isPrimary: true, width: 40, height: 40 }
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
function show(isOnChest: boolean) {
  render(
    <MemoryRouter>
      <SosHoldProvider>
        <SosButton job={{ id: 'j1' } as Job} isOnChest={isOnChest} />
      </SosHoldProvider>
    </MemoryRouter>,
  )
  return screen.getByRole('button', { name: /^SOS/ })
}
async function press(button: HTMLElement, ms: number, touch: object = {}) {
  fireEvent.pointerDown(button, { ...FINGER, ...touch })
  await wait(ms)
  fireEvent.pointerUp(button, { ...FINGER, ...touch })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('sends after a whole hold, and asks when it was let go too soon', async () => {
  const button = show(false)
  await press(button, 700)
  expect(jobs.callForHelp).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Yes, send SOS' })).toBeInTheDocument()
  await press(button, 1_500)
  expect(jobs.callForHelp).toHaveBeenCalledOnce()
})

it('takes no shirt for a finger, and still sends for a finger', async () => {
  const button = show(true)
  await press(button, 700)
  // A question on a screen that lies against them would be answered by the shirt.
  expect(screen.queryByRole('button', { name: 'Yes, send SOS' })).toBeNull()
  expect(button).toHaveTextContent('SOS NOT SENT')
  await wait(7_000)
  expect(button).not.toHaveTextContent('NOT SENT')
  await press(button, 3_000, { width: 200 })
  expect(button).toHaveTextContent('NOT SENT')
  fireEvent.pointerDown(button, FINGER)
  await wait(500)
  fireEvent.pointerDown(document.body, { pointerId: 2, width: 200 })
  await wait(3_000)
  expect(jobs.callForHelp).not.toHaveBeenCalled()
  fireEvent.pointerUp(button, FINGER)
  // It starts like a finger, and then the shirt lies down on it.
  fireEvent.pointerDown(button, FINGER)
  fireEvent.pointerMove(button, { ...FINGER, width: 180 })
  await wait(3_000)
  expect(jobs.callForHelp).not.toHaveBeenCalled()
  fireEvent.pointerDown(button, FINGER)
  // A browser tells the window about this same touch only now, and then it rains.
  fireEvent.pointerDown(document.body, FINGER)
  fireEvent.pointerDown(document.body, { ...FINGER, pointerId: 3 })
  await wait(1_500)
  expect(jobs.callForHelp).toHaveBeenCalledOnce()
})
