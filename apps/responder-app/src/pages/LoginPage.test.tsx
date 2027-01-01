import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const mockNavigate = vi.hoisted(() => vi.fn())
const mockSignIn = vi.hoisted(() => vi.fn())
const mockSendLink = vi.hoisted(() => vi.fn())
const mockSignOut = vi.hoisted(() => vi.fn())
const mockGetIdTokenResult = vi.hoisted(() => vi.fn())
const mockResolver = vi.hoisted(() => vi.fn())

vi.mock('../app/firebase', () => ({
  auth: {},
}))
vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>()
  return {
    ...actual,
    signInWithEmailAndPassword: mockSignIn,
    sendPasswordResetEmail: mockSendLink,
    signOut: mockSignOut,
    getMultiFactorResolver: mockResolver,
    TotpMultiFactorGenerator: {
      assertionForSignIn: (uid: string, code: string) => ({ uid, code }),
    },
  }
})
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => mockNavigate }
})

import { LoginPage } from './LoginPage'

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('VITE_USE_EMULATOR', 'false')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('renders Bantayog branding and login form', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    expect(screen.getByText(/bantayog alert/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('submits email and password to Firebase Auth', async () => {
    mockSignIn.mockResolvedValue({
      user: { getIdTokenResult: mockGetIdTokenResult },
    })
    mockGetIdTokenResult.mockResolvedValue({
      claims: { role: 'responder' },
    })

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/email/i), 'test@bantayog.test')
    await user.type(screen.getByLabelText(/password/i), 'Test1234!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(mockSignIn).toHaveBeenCalledWith(expect.anything(), 'test@bantayog.test', 'Test1234!')
    expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true })
  })

  it('rejects non-responder accounts with error message', async () => {
    mockSignIn.mockResolvedValue({
      user: { getIdTokenResult: mockGetIdTokenResult },
    })
    mockGetIdTokenResult.mockResolvedValue({
      claims: { role: 'citizen' },
    })
    mockSignOut.mockResolvedValue(undefined)

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/email/i), 'citizen@bantayog.test')
    await user.type(screen.getByLabelText(/password/i), 'Test1234!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    await screen.findByRole('alert')
    expect(screen.getByRole('alert')).toHaveTextContent(/not a responder\. ask your agency/i)
    expect(mockSignOut).toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('displays error when signInWithEmailAndPassword fails', async () => {
    mockSignIn.mockRejectedValue({ code: 'auth/invalid-credential' })

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/email/i), 'bad@bantayog.test')
    await user.type(screen.getByLabelText(/password/i), 'wrong')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    await screen.findByRole('alert')
    expect(screen.getByRole('alert')).toHaveTextContent('The email or the password is wrong.')
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('asks for the code when the account has a second step, and lets them in with it', async () => {
    mockSignIn.mockRejectedValue({ code: 'auth/multi-factor-auth-required' })
    mockGetIdTokenResult.mockResolvedValue({ claims: { role: 'responder' } })
    const resolveSignIn = vi
      .fn()
      .mockRejectedValueOnce({ code: 'auth/invalid-verification-code' })
      .mockResolvedValueOnce({ user: { getIdTokenResult: mockGetIdTokenResult } })
    mockResolver.mockReturnValue({ hints: [{ factorId: 'totp', uid: 'f1' }], resolveSignIn })
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/email/i), 'test@bantayog.test')
    await user.type(screen.getByLabelText(/password/i), 'Test1234!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    await user.type(await screen.findByLabelText(/6 numbers/i), '111111')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/wrong or too old/i)

    await user.type(screen.getByLabelText(/6 numbers/i), '123 456')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(resolveSignIn).toHaveBeenLastCalledWith({ uid: 'f1', code: '123456' })
    expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true })
  })

  it('shows loading state while signing in', async () => {
    mockSignIn.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 100)))

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/email/i), 'test@bantayog.test')
    await user.type(screen.getByLabelText(/password/i), 'Test1234!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(screen.getByRole('button', { name: /one moment/i })).toBeDisabled()
  })

  it('skips role check and navigates when emulator mode is active', async () => {
    vi.stubEnv('VITE_USE_EMULATOR', 'true')
    mockSignIn.mockResolvedValue({
      user: { getIdTokenResult: mockGetIdTokenResult },
    })
    mockGetIdTokenResult.mockResolvedValue({ claims: {} })

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/email/i), 'test@bantayog.test')
    await user.type(screen.getByLabelText(/password/i), 'Test1234!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true })
    expect(mockSignOut).not.toHaveBeenCalled()
  })

  it('sends a link to choose a new password, without asking the office', async () => {
    mockSendLink.mockResolvedValue(undefined)
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Forgot your password?' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Type your email above first.')
    await user.type(screen.getByLabelText(/email/i), 'ana@example.com')
    await user.click(screen.getByRole('button', { name: 'Forgot your password?' }))
    expect(mockSendLink).toHaveBeenCalledWith(expect.anything(), 'ana@example.com')
    expect(await screen.findByRole('status')).toHaveTextContent('Look in your email.')
  })
})
