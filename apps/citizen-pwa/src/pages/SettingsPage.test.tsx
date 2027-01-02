import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mockSignOut = vi.fn()

vi.mock('firebase/auth', () => ({
  signOut: (...args: unknown[]) => mockSignOut(...args),
}))

vi.mock('../services/firebase.js', () => ({
  auth: () => ({}),
  hasFirebaseConfig: () => false,
}))

vi.mock('../components/Toggle.js', () => ({
  Toggle: ({ label }: { label: string }) => (
    <div role="switch" aria-label={label} aria-checked="false" />
  ),
}))

vi.mock('../components/DeleteAccountFlow.js', () => ({
  DeleteAccountFlow: () => <div>Delete Account Flow</div>,
}))

vi.mock('../hooks/useToast.js', () => ({
  useToast: () => ({ toast: vi.fn() }),
}))

vi.mock('../lib/ringing.js', () => ({
  useRinging: () => 'off',
  turnOnRinging: vi.fn(),
  turnOffRinging: vi.fn(),
}))

vi.mock('../services/callables.js', () => ({
  requestDataExport: vi.fn().mockResolvedValue(undefined),
}))

import { SettingsPage } from './SettingsPage'
import { setLanguage } from '../hooks/useLanguage.js'

describe('SettingsPage', () => {
  it('renders all sections', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )
    expect(screen.getByText('Settings')).toBeInTheDocument()
    expect(screen.getByText('Alerts on this phone')).toBeInTheDocument()
    expect(screen.getByText('Find my location for me')).toBeInTheDocument()
    expect(screen.getByText(/Reports you write are saved on this phone/)).toBeInTheDocument()
    // Download my data is gated on authenticated user
    expect(screen.queryByText('Download my data')).not.toBeInTheDocument()
    expect(screen.getByText('Privacy Policy')).toBeInTheDocument()
  })

  it('makes the text-only actions generous touch targets', () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveClass('min-h-14')
  })

  it('switches the whole screen to Filipino and back', () => {
    setLanguage('en')
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    )
    const english = screen.getByRole('radio', { name: 'English' })
    expect(english).toBeChecked()

    fireEvent.click(screen.getByRole('radio', { name: 'Filipino' }))

    expect(screen.getByRole('heading', { name: 'Mga Setting' })).toBeInTheDocument()
    expect(screen.getByText('Mga alerto sa phone na ito')).toBeInTheDocument()
    expect(screen.getByRole('main')).toHaveAttribute('lang', 'fil')

    fireEvent.click(screen.getByRole('radio', { name: 'English' }))
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument()
  })
})
