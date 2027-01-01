import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

const mockNavigate = vi.hoisted(() => vi.fn())
const mockSignOut = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const mockSignInWithEmailAndPassword = vi.hoisted(() => vi.fn())
const mockSendPasswordResetEmail = vi.hoisted(() => vi.fn())
const mockResolveSignIn = vi.hoisted(() => vi.fn())
const mockAnnounce = vi.hoisted(() => vi.fn())

// Mutable state to simulate useAuth transitions after sign-in
let mockUser: { uid: string } | null = null
let mockAuthLoading = false

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: mockSignInWithEmailAndPassword,
  signOut: mockSignOut,
  sendPasswordResetEmail: mockSendPasswordResetEmail,
  getMultiFactorResolver: () => ({
    hints: [{ uid: 'f1', factorId: 'totp' }],
    resolveSignIn: mockResolveSignIn,
  }),
  TotpMultiFactorGenerator: {
    assertionForSignIn: (uid: string, code: string) => ({ uid, code }),
  },
}))

vi.mock('../app/firebase', () => ({
  auth: { currentUser: null },
}))

vi.mock('@bantayog/shared-ui', () => ({
  useAuth: () => ({ user: mockUser, loading: mockAuthLoading }),
}))

vi.mock('../components/LiveAnnouncer', () => ({
  announce: mockAnnounce,
}))

import { LoginPage } from '../pages/LoginPage'

function mockUserWithRole(role: string) {
  return {
    user: {
      getIdTokenResult: vi.fn().mockResolvedValue({
        claims: { role },
      }),
    },
  }
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUser = null
    mockAuthLoading = false
  })

  it('rejects legacy superadmin role and shows error', async () => {
    const user = userEvent.setup()
    mockSignInWithEmailAndPassword.mockResolvedValue(mockUserWithRole('superadmin'))

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText(/email/i), 'superadmin@test.local')
    await user.type(screen.getByLabelText(/^password/i), 'test123456')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This account does not have admin privileges.',
    )
    expect(mockSignOut).toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
    expect(mockAnnounce).toHaveBeenCalledWith('This account does not have admin privileges.')
  })

  it('rejects legacy admin role and shows error', async () => {
    const user = userEvent.setup()
    mockSignInWithEmailAndPassword.mockResolvedValue(mockUserWithRole('admin'))

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText(/email/i), 'admin@test.local')
    await user.type(screen.getByLabelText(/^password/i), 'test123456')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This account does not have admin privileges.',
    )
    expect(mockSignOut).toHaveBeenCalled()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('shows inline email error on blur for invalid email', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const emailInput = screen.getByLabelText(/email/i)
    await user.type(emailInput, 'not-an-email')
    await user.tab() // blur

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Please enter a valid email address.',
    )
  })

  it('disables submit when email is invalid or password is empty', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const submitButton = screen.getByRole('button', { name: /sign in/i })
    expect(submitButton).toBeDisabled()

    await user.type(screen.getByLabelText(/email/i), 'valid@test.local')
    // still disabled — no password
    expect(submitButton).toBeDisabled()

    await user.type(screen.getByLabelText(/^password/i), 'secret123')
    expect(submitButton).not.toBeDisabled()
  })

  it('renders forgot password link', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('Forgot password?')).toBeInTheDocument()
  })

  it('shows email error when clicking forgot password with invalid email', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await user.click(screen.getByText('Forgot password?'))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Please enter a valid email address to reset your password.',
    )
    expect(mockSendPasswordResetEmail).not.toHaveBeenCalled()
  })

  it('sends reset email and shows success message', async () => {
    const user = userEvent.setup()
    mockSendPasswordResetEmail.mockResolvedValue(undefined)

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText(/email/i), 'admin@test.local')
    await user.click(screen.getByText('Forgot password?'))

    await waitFor(() => {
      expect(mockSendPasswordResetEmail).toHaveBeenCalledWith(expect.anything(), 'admin@test.local')
    })

    expect(screen.getByText('Check your email for a password reset link.')).toBeInTheDocument()
  })

  it('shows error when sendPasswordResetEmail fails', async () => {
    const user = userEvent.setup()
    mockSendPasswordResetEmail.mockRejectedValue(new Error('User not found'))

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText(/email/i), 'unknown@test.local')
    await user.click(screen.getByText('Forgot password?'))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('User not found')
    })
  })

  it('opens the app ONLY after auth state propagates (not from submit)', async () => {
    const user = userEvent.setup()
    mockSignInWithEmailAndPassword.mockResolvedValue(mockUserWithRole('provincial_superadmin'))

    const { rerender } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText(/email/i), 'superadmin@test.local')
    await user.type(screen.getByLabelText(/^password/i), 'test123456')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    // Wait for handleSubmit to finish
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /sign in/i })).not.toBeDisabled()
    })

    // Navigating from submit is the bug. After the fix, navigate should NOT have
    // been called yet because the batched auth state hasn't propagated.
    expect(mockNavigate).not.toHaveBeenCalled()

    // Simulate AuthProvider state change after onAuthStateChanged fires
    mockUser = { uid: 'test-superadmin' }
    rerender(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true })
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows escalation hint after role verification failure', async () => {
    const user = userEvent.setup()
    mockSignInWithEmailAndPassword.mockResolvedValue(mockUserWithRole('superadmin'))

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText(/email/i), 'superadmin@test.local')
    await user.type(screen.getByLabelText(/^password/i), 'test123456')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This account does not have admin privileges.',
    )
    expect(screen.getByText('Need access? Contact your provincial superadmin.')).toBeInTheDocument()
  })

  it('toggles password visibility', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const passwordInput = screen.getByLabelText(/^password/i)
    expect(passwordInput).toHaveAttribute('type', 'password')

    const toggleButton = screen.getByRole('button', { name: /show password/i })
    await user.click(toggleButton)

    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: /hide password/i })).toBeInTheDocument()
  })

  it('shows caps lock warning when CapsLock is on', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    const passwordInput = screen.getByLabelText(/^password/i)
    const original = KeyboardEvent.prototype.getModifierState

    try {
      KeyboardEvent.prototype.getModifierState = () => true
      fireEvent.keyDown(passwordInput, { key: 'a' })
      expect(screen.getByText('Caps Lock is on')).toBeInTheDocument()

      KeyboardEvent.prototype.getModifierState = () => false
      fireEvent.keyUp(passwordInput, { key: 'a' })
      expect(screen.queryByText('Caps Lock is on')).not.toBeInTheDocument()
    } finally {
      KeyboardEvent.prototype.getModifierState = original
    }
  })

  it('maps Firebase error codes to friendly messages', async () => {
    const user = userEvent.setup()
    mockSignInWithEmailAndPassword.mockRejectedValue(
      Object.assign(new Error('Firebase: Error (auth/invalid-credential).'), {
        code: 'auth/invalid-credential',
      }),
    )

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText(/email/i), 'admin@test.local')
    await user.type(screen.getByLabelText(/^password/i), 'wrongpass')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password. Please try again.',
    )
    expect(mockAnnounce).toHaveBeenCalledWith('Error: Invalid email or password. Please try again.')
  })

  it('asks for the 6 numbers when the account has a second step', async () => {
    const user = userEvent.setup()
    mockSignInWithEmailAndPassword.mockRejectedValue({ code: 'auth/multi-factor-auth-required' })
    mockResolveSignIn
      .mockRejectedValueOnce(
        Object.assign(new Error('x'), { code: 'auth/invalid-verification-code' }),
      )
      .mockResolvedValueOnce(mockUserWithRole('municipal_admin'))
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    await user.type(screen.getByLabelText(/email/i), 'daet@test.local')
    await user.type(screen.getByLabelText(/^password/i), 'test123456')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    const code = await screen.findByLabelText(/The 6 numbers/)
    expect(code).toHaveFocus()
    await user.type(code, '111111')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The code is wrong or too old.')

    await user.type(screen.getByLabelText(/The 6 numbers/), '222222')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => {
      expect(mockResolveSignIn).toHaveBeenLastCalledWith({ uid: 'f1', code: '222222' })
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
