import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { setLanguage } from '../hooks/useLanguage.js'

const mockAlerts = vi.fn()

vi.mock('../hooks/useAlerts.js', () => ({
  useAlerts: () => mockAlerts(),
}))

vi.mock('../hooks/useAlertReadState.js', () => ({
  useAlertReadState: () => ({
    markAsRead: vi.fn(),
    isUnread: (id: string) => id === 'unread-alert',
    unreadCount: (ids: string[]) => ids.filter((id) => id === 'unread-alert').length,
    readAlerts: {},
  }),
}))

import { AlertsTab } from './AlertsTab'

describe('AlertsTab', () => {
  it('renders without crashing', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: false })
    const { container } = render(<AlertsTab />)
    expect(container).toBeInTheDocument()
  })

  it('shows empty state when no alerts', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: false })
    render(<AlertsTab />)
    expect(screen.getByText('No active alerts')).toBeInTheDocument()
  })

  it('renders issuedBy row when present', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'a1',
          title: 'Flood Warning',
          body: 'Rising water levels',
          severity: 'high',
          publishedAt: Date.now(),
          issuedBy: 'Daet MDRRMO',
        },
      ],
      loading: false,
    })
    render(<AlertsTab />)
    expect(screen.getByText('Issued by: Daet MDRRMO')).toBeInTheDocument()
  })

  it('does not render issuedBy row when absent', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'a1',
          title: 'Flood Warning',
          body: 'Rising water levels',
          severity: 'high',
          publishedAt: Date.now(),
        },
      ],
      loading: false,
    })
    render(<AlertsTab />)
    expect(screen.queryByText(/Issued by:/)).not.toBeInTheDocument()
  })

  it('shows loading skeletons when loading=true', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: true })
    render(<AlertsTab />)
    expect(screen.getByText('Alerts')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Loading alerts')
    expect(screen.queryByText('No active alerts')).not.toBeInTheDocument()
  })

  it('shows error state when error is set', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: false, error: new Error('Network failure') })
    render(<AlertsTab />)
    expect(screen.getByText('Could not load alerts')).toBeInTheDocument()
    // Raw Firestore messages are English-only and meaningless to residents.
    expect(screen.getByText(/does not mean it is safe/)).toBeInTheDocument()
    expect(screen.queryByText('Network failure')).not.toBeInTheDocument()
  })

  it('shows critical alert strip for critical severity', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'c1',
          title: 'Emergency',
          body: 'Evacuate now',
          severity: 'critical',
          publishedAt: Date.now(),
        },
      ],
      loading: false,
    })
    render(<AlertsTab />)
    expect(screen.getByText('Active emergency alert in effect')).toBeInTheDocument()
  })

  it('files an old critical alert under Earlier and calls nothing active', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'old',
          title: 'Last week',
          body: 'body',
          severity: 'critical',
          publishedAt: Date.now() - 7 * 24 * 3_600_000,
        },
      ],
      loading: false,
    })
    render(<AlertsTab />)
    expect(screen.queryByText('Active emergency alert in effect')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Earlier' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'In effect now' })).not.toBeInTheDocument()
  })

  it('names the towns an alert covers', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'a1',
          title: 'Flood',
          body: 'body',
          severity: 'high',
          publishedAt: Date.now(),
          municipalityIds: ['daet', 'basud'],
        },
      ],
      loading: false,
    })
    render(<AlertsTab />)
    expect(screen.getByText('Daet, Basud')).toBeInTheDocument()
  })

  it('shows unread count in header', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'unread-alert',
          title: 'Alert 1',
          body: 'body',
          severity: 'low',
          publishedAt: Date.now(),
        },
        {
          id: 'read-alert',
          title: 'Alert 2',
          body: 'body',
          severity: 'low',
          publishedAt: Date.now(),
        },
      ],
      loading: false,
    })
    render(<AlertsTab />)
    expect(screen.getByText('1 unread alert')).toBeInTheDocument()
  })

  it('renders multiple alert cards', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        { id: 'a1', title: 'Low Alert', body: 'body', severity: 'low', publishedAt: Date.now() },
        { id: 'a2', title: 'High Alert', body: 'body', severity: 'high', publishedAt: Date.now() },
      ],
      loading: false,
    })
    render(<AlertsTab />)
    expect(screen.getByText('Low Alert')).toBeInTheDocument()
    expect(screen.getByText('High Alert')).toBeInTheDocument()
    expect(screen.getByTestId('alert-card-a1')).toBeInTheDocument()
    expect(screen.getByTestId('alert-card-a2')).toBeInTheDocument()
  })
})

describe('AlertsTab in Filipino', () => {
  afterEach(() => {
    setLanguage('en')
  })

  const critical = {
    id: 'unread-alert',
    title: 'Babala sa baha',
    body: 'Lumikas sa mataas na lugar.',
    severity: 'critical',
    publishedAt: Date.now() - 5 * 60_000,
    issuedBy: 'Daet MDRRMO',
  }

  it('reads the list in Filipino', () => {
    setLanguage('fil')
    mockAlerts.mockReturnValue({ alerts: [critical], loading: false, error: null })
    const { container } = render(<AlertsTab />)

    expect(container.firstElementChild).toHaveAttribute('lang', 'fil')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mga Alerto')
    expect(screen.getByText('1 hindi pa nababasang alerto')).toBeInTheDocument()
    expect(screen.getByText('May umiiral na emergency alert')).toBeInTheDocument()
    expect(screen.getByText('KRITIKAL')).toBeInTheDocument()
    expect(screen.getByText('Inilabas ng: Daet MDRRMO')).toBeInTheDocument()
    expect(screen.getByText('5 min ang nakalipas')).toBeInTheDocument()
  })

  it('reads the alert detail sheet in Filipino', () => {
    setLanguage('fil')
    mockAlerts.mockReturnValue({ alerts: [critical], loading: false, error: null })
    render(<AlertsTab />)
    fireEvent.click(screen.getByTestId('alert-card-unread-alert'))

    const dialog = screen.getByRole('dialog', { name: 'Babala sa baha' })
    expect(dialog.closest('[lang]')).toHaveAttribute('lang', 'fil')
    expect(dialog).toHaveTextContent('Inilabas ng: Daet MDRRMO')
    expect(dialog).toHaveTextContent('KRITIKAL')
    expect(screen.getAllByRole('button', { name: 'Isara' }).length).toBeGreaterThan(0)
  })

  it('reads the empty and error states in Filipino', () => {
    setLanguage('fil')
    mockAlerts.mockReturnValue({ alerts: [], loading: false, error: null })
    const { unmount } = render(<AlertsTab />)
    expect(screen.getByText('Walang aktibong alerto')).toBeInTheDocument()
    unmount()

    mockAlerts.mockReturnValue({ alerts: [], loading: false, error: new Error('offline') })
    render(<AlertsTab />)
    expect(screen.getByRole('alert')).toHaveTextContent('Hindi makuha ang mga alerto')
    expect(screen.getByRole('alert')).toHaveTextContent('Hindi ibig sabihin nito na ligtas na.')
  })
})
