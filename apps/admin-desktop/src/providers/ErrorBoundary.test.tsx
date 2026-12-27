import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ErrorBoundary, WindowGuard } from './ErrorBoundary'

let broken = true
function Part() {
  if (broken) throw new Error('chunk 12 is undefined')
  return <p>The part</p>
}
const page = (where = '/a') => (
  <>
    <p>SOS</p>
    <ErrorBoundary title="This page stopped working." where={where}>
      <Part />
    </ErrorBoundary>
  </>
)

beforeEach(() => {
  broken = true
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
})

it('keeps everything around a broken part, and brings it back by itself', () => {
  render(page())
  expect(screen.getByText('SOS')).toBeVisible()
  expect(screen.getByRole('alert')).toHaveTextContent('This page stopped working.')
  expect(screen.queryByText(/chunk 12/)).toBeNull()
  broken = false
  act(() => {
    vi.advanceTimersByTime(5_000)
  })
  expect(screen.getByText('The part')).toBeVisible()
})

it('does not carry the trouble to another page', () => {
  const { rerender } = render(page())
  broken = false
  rerender(page('/b'))
  expect(screen.getByText('The part')).toBeVisible()
})

it('closes a broken window and says so, instead of taking the page along', () => {
  const onBroken = vi.fn()
  render(
    <>
      <p>SOS</p>
      <WindowGuard onBroken={onBroken}>
        <Part />
      </WindowGuard>
    </>,
  )
  expect(screen.getByText('SOS')).toBeVisible()
  expect(onBroken).toHaveBeenCalledOnce()
})
