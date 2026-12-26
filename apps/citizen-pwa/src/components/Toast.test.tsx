import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { Toast } from './Toast'
import { useToast } from '../hooks/useToast.js'

vi.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))
vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  motion: {
    p: ({ children, role }: React.HTMLAttributes<HTMLParagraphElement>) => (
      <p role={role}>{children}</p>
    ),
  },
}))

/** Any screen: it asks for a message but draws none itself. */
function Screen() {
  const { toast } = useToast()
  return (
    <>
      <button
        onClick={() => {
          toast('Saved!', 'success')
        }}
      >
        save
      </button>
      <button
        onClick={() => {
          toast('Could not send', 'error')
        }}
      >
        fail
      </button>
    </>
  )
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Toast', () => {
  it('draws a message any screen sends, then takes it away', () => {
    render(
      <>
        <Screen />
        <Toast />
      </>,
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    act(() => {
      screen.getByText('save').click()
    })
    expect(screen.getByRole('status')).toHaveTextContent('Saved!')
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('announces a failure at once, and gives it its full time after an earlier message', () => {
    render(
      <>
        <Screen />
        <Toast />
      </>,
    )
    act(() => {
      screen.getByText('save').click()
      vi.advanceTimersByTime(4000)
      screen.getByText('fail').click()
    })
    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not send')
  })
})
