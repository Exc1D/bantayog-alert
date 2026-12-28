import { act, render, screen } from '@testing-library/react'
import { RouterProvider } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAuth } from '@bantayog/shared-ui'
import { router } from '../routes'

vi.mock('../app/firebase', () => ({ db: {}, rtdb: {}, auth: {}, functions: {} }))

const refreshClaims = vi.fn(() => Promise.resolve())
const signedIn = (claims: Record<string, unknown> | null, loading = false) => {
  vi.mocked(useAuth).mockReturnValue({
    user: { uid: 'a' },
    claims,
    loading,
    refreshClaims,
    signOut: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>)
}

beforeEach(() => {
  vi.useFakeTimers()
  refreshClaims.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
})

it('never says that an account has no area when the server only did not answer', () => {
  signedIn(null)
  render(<RouterProvider router={router} />)
  expect(screen.queryByText(/no admin area/)).toBeNull()
  act(() => {
    vi.advanceTimersByTime(10_000)
  })
  expect(screen.getByRole('alert')).toHaveTextContent('We cannot reach the server.')
  expect(screen.getByRole('alert')).toHaveTextContent('Use radio or phone.')
  // It keeps asking by itself.
  expect(refreshClaims).toHaveBeenCalled()
})

it('says the same when signing in again takes too long', () => {
  signedIn(null, true)
  render(<RouterProvider router={router} />)
  expect(screen.getByRole('status')).toHaveTextContent('Opening…')
  act(() => {
    vi.advanceTimersByTime(10_000)
  })
  expect(screen.getByRole('alert')).toHaveTextContent('We cannot reach the server.')
})

it('says so when the server answered and the account has no area', () => {
  signedIn({ role: 'citizen' })
  render(<RouterProvider router={router} />)
  expect(screen.getByText('This account has no admin area.')).toBeVisible()
})
