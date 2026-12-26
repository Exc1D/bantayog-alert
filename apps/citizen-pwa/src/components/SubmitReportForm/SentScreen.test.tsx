import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Draft } from '../../services/draft-store.js'

const { mockAccount, mockFcm, mockToast } = vi.hoisted(() => ({
  mockAccount: vi.fn(),
  mockFcm: vi.fn(),
  mockToast: vi.fn(),
}))
vi.mock('../ProfileTab/useAccount.js', () => ({ useAccount: () => mockAccount() as unknown }))
vi.mock('../../hooks/useFcmToken.js', () => ({ useFcmToken: () => mockFcm() as unknown }))
vi.mock('../../hooks/useToast.js', () => ({ useToast: () => ({ toast: mockToast }) }))
vi.mock('../../hooks/useMunicipalityContact.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../hooks/useMunicipalityContact.js')>()
  return {
    ...real,
    useMunicipalityContact: (townId: string | undefined) =>
      townId === 'labo'
        ? { label: 'Labo MDRRMO', hotline: '(054) 123-4567' }
        : real.DEFAULT_CONTACT,
  }
})

import { setLanguage } from '../../hooks/useLanguage.js'
import { SentScreen } from './SentScreen.js'

const draft = {
  id: 'draft-1',
  publicRef: 'a1b2c3d4',
  municipalityId: 'labo',
  reportType: 'flood',
  barangay: 'Fundado',
  description: 'Knee-deep water.',
  severity: 'medium',
  triage: { peopleInjured: false, peopleTrapped: false, locationConfidence: 'manual' },
} as Draft

function renderSent(
  outcome: Parameters<typeof SentScreen>[0]['outcome'],
  overrides: Partial<Draft> = {},
) {
  const onRetry = vi.fn()
  const view = render(
    <MemoryRouter>
      <SentScreen
        outcome={outcome}
        draft={{ ...draft, ...overrides }}
        secret="SECRET123"
        onRetry={onRetry}
      />
    </MemoryRouter>,
  )
  return { ...view, onRetry }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockAccount.mockReturnValue({ isRegistered: false })
  mockFcm.mockReturnValue({ permission: 'default', requestPermission: vi.fn() })
})

afterEach(() => {
  setLanguage('en')
  vi.unstubAllGlobals()
})

describe('SentScreen', () => {
  it('thanks the person, says who has it, and leads to the tracking page', () => {
    renderSent('server_confirmed')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Thank you. We got it.')
    expect(screen.getByRole('status')).toHaveTextContent('Your report is with Labo MDRRMO.')
    expect(screen.getByRole('link', { name: 'Follow my report' })).toHaveAttribute(
      'href',
      '/track/a1b2c3d4',
    )
    expect(screen.getByText('a1b2c3d4')).toBeInTheDocument()
  })

  // The server decides whose report it is; a guess here named the wrong office.
  it.each([{ location: { lat: 14.15, lng: 122.83 } }, { municipalityId: 'vinzons' }])(
    'does not name an office it cannot be sure of: %o',
    (where) => {
      const { municipalityId: _town, ...rest } = draft
      render(
        <MemoryRouter>
          <SentScreen
            outcome="server_confirmed"
            draft={{ ...rest, ...where }}
            secret="SECRET123"
            onRetry={vi.fn()}
          />
        </MemoryRouter>,
      )
      expect(screen.getByRole('status')).toHaveTextContent('Your report is with MDRRMO.')
    },
  )

  it('puts 911 first when someone is trapped or hurt, and never celebrates', () => {
    const { container } = renderSent('server_confirmed', {
      triage: { peopleInjured: false, peopleTrapped: true, locationConfidence: 'manual' },
    })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Labo MDRRMO has your report',
    )
    expect(screen.getByRole('status')).toHaveTextContent('This is not a guaranteed rescue.')
    const [first, second] = screen.getAllByRole('link')
    expect(first).toHaveAttribute('href', 'tel:911')
    expect(second).toHaveAttribute('href', 'tel:0541234567')
    expect(container.querySelector('[data-sky]')).toHaveAttribute('data-sky', 'emergency')
  })

  it.each(['queued', 'failed_retryable'] as const)(
    'never lets an unsent rescue report look done: %s',
    (outcome) => {
      const { container } = renderSent(outcome, {
        triage: { peopleInjured: true, peopleTrapped: false, locationConfidence: 'manual' },
      })
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Not sent yet')
      expect(screen.getByRole('alert')).toHaveTextContent(/^Call 911 now\./)
      expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', 'tel:911')
      expect(container.querySelector('[data-sky]')).toHaveAttribute('data-sky', 'emergency')
    },
  )

  // No text messages are sent yet, so none may be promised.
  it('promises no text message', () => {
    const { container } = renderSent('server_confirmed')
    expect(container).not.toHaveTextContent(/text you/i)
  })

  it('keeps a copy of the number and the code, and says when it could not', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValue(new Error('no'))
    vi.stubGlobal('navigator', { userAgent: 'test', clipboard: { writeText } })
    renderSent('server_confirmed')
    const keep = screen.getByRole('button', { name: 'Keep a copy' })
    fireEvent.click(keep)
    await waitFor(() => {
      expect(mockToast).toHaveBeenLastCalledWith('Copied!', 'success')
    })
    const kept = String(writeText.mock.calls[0]?.[0])
    expect(kept).toContain('a1b2c3d4')
    expect(kept).toContain('SECRET123')
    fireEvent.click(keep)
    await waitFor(() => {
      expect(mockToast).toHaveBeenLastCalledWith(expect.any(String), 'error')
    })
  })

  it('opens the share sheet of the phone, and closing it is not an error', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'))
    const writeText = vi.fn()
    vi.stubGlobal('navigator', { userAgent: 'test', share, clipboard: { writeText } })
    renderSent('server_confirmed')
    fireEvent.click(screen.getByRole('button', { name: 'Keep a copy' }))
    await waitFor(() => {
      expect(share).toHaveBeenCalledOnce()
    })
    expect(writeText).not.toHaveBeenCalled()
    expect(mockToast).not.toHaveBeenCalled()
  })

  it('gives the office number for whoever has something to add', () => {
    renderSent('server_confirmed')
    expect(screen.getByRole('link', { name: 'Call Labo MDRRMO' })).toHaveAttribute(
      'href',
      'tel:0541234567',
    )
  })

  it('celebrates only when the report arrived and nobody waits for rescue', () => {
    const calm = (view: ReturnType<typeof renderSent>) =>
      view.container.querySelector('header')?.getAttribute('data-calm')
    expect(calm(renderSent('server_confirmed'))).toBe('true')
    expect(calm(renderSent('queued'))).toBe('false')
    const triage = { peopleInjured: false, peopleTrapped: true, locationConfidence: 'manual' }
    expect(calm(renderSent('server_confirmed', { triage } as Partial<Draft>))).toBe('false')
  })

  it.each(['queued', 'failed_retryable'] as const)(
    'offers another way out while %s, with the report already written',
    (outcome) => {
      const { onRetry } = renderSent(outcome)
      expect(screen.getByRole('alert')).toHaveTextContent('Call or text now.')
      expect(screen.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
      expect(screen.getByRole('link', { name: 'Call Labo MDRRMO' })).toHaveAttribute(
        'href',
        'tel:0541234567',
      )
      const sms = screen.getByRole('link', { name: 'Send as text' }).getAttribute('href') ?? ''
      expect(sms).toMatch(/^sms:0541234567\?body=/)
      expect(decodeURIComponent(sms)).toContain('BANTAYOG A1B2C3D4')
      expect(screen.queryByText('SECRET123')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Try sending again' }))
      expect(onRetry).toHaveBeenCalledOnce()
    },
  )

  it('stops offering to resend once sending is given up', () => {
    renderSent('failed_terminal')
    expect(screen.getByRole('alert')).toHaveTextContent('Call 911 or Labo MDRRMO now.')
    expect(screen.queryByRole('button', { name: 'Try sending again' })).not.toBeInTheDocument()
  })

  it('offers notifications only to people with an account', async () => {
    renderSent('server_confirmed').unmount()
    expect(screen.queryByRole('button', { name: 'Get notified' })).not.toBeInTheDocument()

    const requestPermission = vi.fn().mockResolvedValue(false)
    mockAccount.mockReturnValue({ isRegistered: true })
    mockFcm.mockReturnValue({ permission: 'default', requestPermission })
    renderSent('server_confirmed')
    fireEvent.click(screen.getByRole('button', { name: 'Get notified' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not enable notifications')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('reads in Filipino', () => {
    setLanguage('fil')
    renderSent('queued')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Wala pang internet')
  })
})
