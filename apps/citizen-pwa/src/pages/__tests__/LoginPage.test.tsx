import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { LoginPage } from '../LoginPage.js'
import { setLanguage } from '../../hooks/useLanguage.js'

// Mock RecaptchaVerifier
const mockRecaptchaVerifier = {
  verify: vi.fn(),
  clear: vi.fn(),
  render: vi.fn(),
}

// Mock Firebase auth (consolidated single mock)
vi.mock('../../hooks/useOfficialEmergency.js', () => ({ useTownWatch: () => 'calm' }))
vi.mock('firebase/auth', async (importOriginal) => {
  const auth = await importOriginal<typeof import('firebase/auth')>()
  return {
    ...auth,
    signInWithPhoneNumber: vi.fn(),
    signInWithCredential: vi.fn(),
    PhoneAuthProvider: {
      credential: vi.fn((verificationId: string, code: string) => ({ verificationId, code })),
    },
    onAuthStateChanged: vi.fn(() => vi.fn()),
    RecaptchaVerifier: vi.fn(function (this: unknown) {
      return mockRecaptchaVerifier
    }),
  }
})

const mockToast = vi.fn()

// Mock useToast
vi.mock('../../hooks/useToast.js', () => ({
  useToast: () => ({
    show: false,
    message: '',
    type: 'info' as const,
    toast: mockToast,
  }),
}))

// Mock firebase services
vi.mock('../../services/firebase.js', () => ({
  auth: () => ({
    currentUser: null,
  }),
  hasFirebaseConfig: () => true,
}))

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  function renderWithRouter() {
    return render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
  }

  it('should render phone input form initially', () => {
    renderWithRouter()
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument()
    expect(screen.getByLabelText(/phone number/i)).toBeInTheDocument()
  })

  it('should show button and input', () => {
    renderWithRouter()
    const continueButton = screen.getByRole('button', { name: /text me a code/i })
    expect(continueButton).toBeInTheDocument()
    expect(continueButton).toHaveAttribute('type', 'submit')
  })

  it('should validate phone number format', async () => {
    renderWithRouter()
    const phoneInput = screen.getByLabelText(/phone number/i)
    const continueButton = screen.getByRole('button', { name: /text me a code/i })

    await userEvent.type(phoneInput, '+63123')
    await userEvent.click(continueButton)

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        'Please enter a valid Philippine mobile number',
        'error',
      )
    })
  })

  it('should submit phone number and show OTP step', async () => {
    const { signInWithPhoneNumber } = await import('firebase/auth')
    vi.mocked(signInWithPhoneNumber).mockResolvedValueOnce({
      verificationId: 'test-verification-id',
      confirm: vi.fn(),
    })

    renderWithRouter()
    const phoneInput = screen.getByLabelText(/phone number/i)
    const continueButton = screen.getByRole('button', { name: /text me a code/i })

    await userEvent.clear(phoneInput)
    await userEvent.type(phoneInput, '0917 123 4567')
    await userEvent.click(continueButton)

    await waitFor(() => {
      expect(signInWithPhoneNumber).toHaveBeenCalledWith(
        expect.anything(),
        '+639171234567',
        expect.anything(),
      )
    })

    await waitFor(() => {
      expect(screen.getByLabelText(/verification code/i)).toBeInTheDocument()
    })
  })

  it('should verify OTP and sign in', async () => {
    const { signInWithPhoneNumber, signInWithCredential } = await import('firebase/auth')
    vi.mocked(signInWithPhoneNumber).mockResolvedValueOnce({
      verificationId: 'test-verification-id',
      confirm: vi.fn(),
    })
    vi.mocked(signInWithCredential).mockResolvedValueOnce({
      user: { uid: 'test-uid' },
    } as unknown as Awaited<ReturnType<typeof signInWithCredential>>)

    renderWithRouter()
    const phoneInput = screen.getByLabelText(/phone number/i)
    const continueButton = screen.getByRole('button', { name: /text me a code/i })

    await userEvent.clear(phoneInput)
    await userEvent.type(phoneInput, '0917 123 4567')
    await userEvent.click(continueButton)

    await waitFor(() => {
      expect(screen.getByLabelText(/verification code/i)).toBeInTheDocument()
    })

    const otpInput = screen.getByLabelText(/verification code/i)
    const signInButton = screen.getByRole('button', { name: /sign in/i })

    await userEvent.type(otpInput, '123456')
    await userEvent.click(signInButton)

    await waitFor(() => {
      expect(signInWithCredential).toHaveBeenCalled()
    })
  })

  it('lets the citizen try again after a failed SMS send', async () => {
    const { signInWithPhoneNumber, RecaptchaVerifier } = await import('firebase/auth')
    vi.mocked(signInWithPhoneNumber)
      .mockRejectedValueOnce(
        Object.assign(new Error('Firebase: Error (auth/network-request-failed).'), {
          code: 'auth/network-request-failed',
        }),
      )
      .mockResolvedValueOnce({ verificationId: 'second-try', confirm: vi.fn() })

    renderWithRouter()
    const phoneInput = screen.getByLabelText(/phone number/i)
    await userEvent.clear(phoneInput)
    await userEvent.type(phoneInput, '0917 123 4567')
    await userEvent.click(screen.getByRole('button', { name: /text me a code/i }))

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith('Network error. Check your connection', 'error')
    })

    await userEvent.click(screen.getByRole('button', { name: /text me a code/i }))

    await waitFor(() => {
      expect(signInWithPhoneNumber).toHaveBeenCalledTimes(2)
    })
    expect(RecaptchaVerifier).toHaveBeenCalledTimes(2)
    expect(mockToast).not.toHaveBeenCalledWith('Failed to initialize reCAPTCHA', 'error')
    expect(await screen.findByLabelText(/verification code/i)).toBeInTheDocument()
  })
})

describe('LoginPage in Filipino', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setLanguage('fil')
  })

  afterEach(() => {
    setLanguage('en')
  })

  it('asks for the number and explains a bad one in Filipino', async () => {
    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )

    expect(container.querySelector('[lang="fil"]')).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'Mag-sign in' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bumalik' })).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Numero ng telepono'), '+63123')
    await userEvent.click(screen.getByRole('button', { name: 'I-text ang code' }))

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        'Maglagay ng wastong numero ng mobile sa Pilipinas',
        'error',
      )
    })
  })
})
