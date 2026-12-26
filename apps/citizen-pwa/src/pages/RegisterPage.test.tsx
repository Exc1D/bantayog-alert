import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { RegisterPage } from './RegisterPage'
import { setLanguage } from '../hooks/useLanguage.js'

const { mockToast, mockLinkWithPhoneNumber } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockLinkWithPhoneNumber: vi.fn(),
}))

vi.mock('../hooks/useOfficialEmergency.js', () => ({ useOfficialEmergency: () => false }))
vi.mock('firebase/auth', () => ({
  linkWithPhoneNumber: (...args: unknown[]) => mockLinkWithPhoneNumber(...args),
  // A function, not an arrow: the page constructs it with `new`.
  RecaptchaVerifier: vi.fn(function () {
    return { clear: vi.fn() }
  }),
  updateProfile: vi.fn(() => Promise.resolve()),
}))

vi.mock('../services/firebase.js', () => ({
  auth: () => ({ currentUser: { uid: 'test' } }),
}))

vi.mock('../hooks/useReducedMotion.js', () => ({
  useReducedMotion: () => false,
}))

vi.mock('../hooks/useToast.js', () => ({
  useToast: () => ({ show: false, message: '', type: 'info', toast: mockToast }),
}))

describe('RegisterPage', () => {
  it('renders Step 1 phone input', () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )
    expect(screen.getByPlaceholderText('+63XXXXXXXXXX')).toBeInTheDocument()
    expect(screen.getByText('Send verification code')).toBeInTheDocument()
  })

  it('says what the screen is for', () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Create account' })).toBeInTheDocument()
  })

  it('explains a failed code send instead of showing the raw Firebase error', async () => {
    mockLinkWithPhoneNumber.mockRejectedValueOnce(
      Object.assign(new Error('Firebase: Error (auth/credential-already-in-use).'), {
        code: 'auth/credential-already-in-use',
      }),
    )
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )
    fireEvent.change(screen.getByPlaceholderText('+63XXXXXXXXXX'), {
      target: { value: '+639171234567' },
    })
    fireEvent.click(screen.getByText('Send verification code'))

    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith(
        'This number is already linked to another account. Sign in instead.',
        'error',
      )
    })
    expect(mockToast).not.toHaveBeenCalledWith(expect.stringContaining('Firebase'), 'error')
  })
})

describe('RegisterPage in Filipino', () => {
  afterEach(() => {
    setLanguage('en')
  })

  it('shows the first step in Filipino', () => {
    setLanguage('fil')
    const { container } = render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )
    expect(container.querySelector('[lang="fil"]')).not.toBeNull()
    expect(screen.getByRole('heading', { name: 'Gumawa ng account' })).toBeInTheDocument()
    expect(screen.getByLabelText('Ilagay ang iyong numero ng telepono')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Ipadala ang verification code' }),
    ).toBeInTheDocument()
  })
})
