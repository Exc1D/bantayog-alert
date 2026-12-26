import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { MyReport } from './MapTab/types.js'

const { mockAuth, mockSignOut, mockReports, mockAlerts, mockToast } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockSignOut: vi.fn(),
  mockReports: vi.fn(),
  mockAlerts: vi.fn(),
  mockToast: vi.fn(),
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, onUser: (user: unknown) => void) => {
    onUser(mockAuth())
    return () => undefined
  },
  signOut: () => mockSignOut() as unknown,
}))
vi.mock('../services/firebase.js', () => ({ auth: () => ({}), hasFirebaseConfig: () => true }))
vi.mock('../hooks/useMyActiveReports.js', () => ({
  useMyActiveReports: () => mockReports() as unknown,
}))
vi.mock('../hooks/useAlerts.js', () => ({ useAlerts: () => mockAlerts() as unknown }))
vi.mock('../hooks/useToast.js', () => ({ useToast: () => ({ toast: mockToast }) }))

import { ProfileTab } from './ProfileTab'
import { setHomeTown } from '../hooks/useHomeTown.js'
import { setLanguage } from '../hooks/useLanguage.js'

const report: MyReport = {
  publicRef: 'ref-1',
  reportType: 'flood',
  severity: 'medium',
  lat: 14.1,
  lng: 122.9,
  submittedAt: Date.now() - 2 * 3_600_000,
  status: 'awaiting_verify',
  municipalityLabel: 'Daet',
  id: 'report-1',
}

function setReports(reports: MyReport[], overrides: Record<string, unknown> = {}) {
  mockReports.mockReturnValue({
    reports,
    loading: false,
    error: null,
    retry: vi.fn(),
    ...overrides,
  })
}

function renderProfile() {
  return render(
    <MemoryRouter>
      <ProfileTab />
    </MemoryRouter>,
  )
}

const asGuest = () => mockAuth.mockReturnValue({ isAnonymous: true, uid: 'anon' })
const asRegistered = () =>
  mockAuth.mockReturnValue({ isAnonymous: false, uid: 'reg', displayName: 'Juan' })

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  setHomeTown('daet')
  mockAlerts.mockReturnValue({ alerts: [], loading: false, error: null })
  mockSignOut.mockResolvedValue(undefined)
  setReports([])
  asGuest()
})

afterEach(() => {
  setLanguage('en')
})

describe('ProfileTab', () => {
  it('greets a guest and offers an account, with nothing to sign out of', () => {
    renderProfile()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hi, neighbor!')
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute(
      'href',
      '/register',
    )
    expect(screen.getByRole('link', { name: 'I already have an account' })).toHaveAttribute(
      'href',
      '/login',
    )
    expect(screen.queryByRole('button', { name: 'Sign out' })).not.toBeInTheDocument()
  })

  it('greets a registered person by name and lets them sign out', async () => {
    asRegistered()
    renderProfile()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hi, Juan!')
    expect(screen.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
      await Promise.resolve()
    })
    expect(mockSignOut).toHaveBeenCalledOnce()
  })

  it('leads with my reports, newest first, each opening its tracking page', () => {
    setReports([
      { ...report, publicRef: 'older', submittedAt: report.submittedAt - 86_400_000 },
      report,
    ])
    renderProfile()
    const mine = screen.getByRole('region', { name: 'My reports' })
    expect(
      within(mine)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/track/ref-1', '/track/older'])
    expect(within(mine).getAllByRole('link')[0]).toHaveTextContent(
      'Flood · Daet · 2h agoBeing reviewed',
    )
  })

  it('says where reports will show up when there are none', () => {
    renderProfile()
    expect(screen.getByText(/Reports you send show up here/)).toBeInTheDocument()
  })

  it('never says there are no reports when they could not be loaded', () => {
    const retry = vi.fn()
    setReports([], { error: 'failed', retry })
    renderProfile()
    expect(screen.queryByText(/Reports you send show up here/)).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent("We can't load your reports right now")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('keeps showing saved reports when their status cannot be refreshed', () => {
    setReports([report], { error: 'failed' })
    renderProfile()
    expect(screen.getByRole('alert')).toHaveTextContent("We can't refresh your report status")
    expect(screen.getByRole('link', { name: /Being reviewed/ })).toBeInTheDocument()
  })

  it('stops playing while an official emergency covers the town', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'a1',
          title: 'Signal No. 3',
          body: 'Evacuate now.',
          severity: 'high',
          publishedAt: Date.now() - 60_000,
          publishedBy: 'mdrrmo',
          affectedMunicipalityIds: ['daet'],
        },
      ],
      loading: false,
      error: null,
    })
    const { container } = renderProfile()
    expect(container.querySelector('header')).toHaveAttribute('data-calm', 'false')
    // The sky is the storm itself, and says why in words.
    expect(container.querySelector('header [data-sky]')).toHaveAttribute('data-sky', 'storm3')
    expect(
      screen.getByRole('link', { name: 'Official alert in Daet Signal No. 3' }),
    ).toHaveAttribute('href', '/alerts')
    expect(screen.getByText(/Go-bag/)).toBeInTheDocument()
    expect(screen.queryByText(/paw print/)).not.toBeInTheDocument()
  })

  it('copies the invitation where the phone cannot share, and says so', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderProfile()
    fireEvent.click(screen.getByRole('button', { name: 'Invite a neighbor' }))
    await waitFor(() => {
      expect(mockToast).toHaveBeenCalledWith('Copied. Paste it in a message.', 'success')
    })
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining(window.location.origin))
    vi.unstubAllGlobals()
  })

  it('reads in Filipino', () => {
    setLanguage('fil')
    setReports([report])
    renderProfile()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Kumusta, kapitbahay!')
    expect(screen.getByRole('link', { name: /Sinusuri/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Gumawa ng account' })).toBeInTheDocument()
  })
})
