import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import { CitizenShell } from './CitizenShell.js'
import { HomeTab } from './HomeTab/index.js'
import { setLanguage } from '../hooks/useLanguage.js'

const mockUseOfflineQueueCount = vi.fn()
const mockUseUIStore = vi.fn()
const mockUseMyActiveReports = vi.fn()
const mockUseAlertReadState = vi.fn()
const mockUseAlerts = vi.fn()
const mockUseReducedMotion = vi.fn()

vi.mock('../hooks/useOfflineQueueCount.js', () => ({
  useOfflineQueueCount: () => mockUseOfflineQueueCount(),
}))

vi.mock('../lib/store.js', () => ({
  useUIStore: (
    selector: (s: {
      navDirection: 'forward'
      setNavDirection: (_d: 'forward' | 'backward') => void
    }) => unknown,
  ) =>
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
    selector(mockUseUIStore()),
}))

vi.mock('../hooks/useMyActiveReports.js', () => ({
  useMyActiveReports: () => mockUseMyActiveReports(),
}))

vi.mock('../hooks/useAlertReadState.js', () => ({
  useAlertReadState: () => mockUseAlertReadState(),
}))

vi.mock('../hooks/useAlerts.js', () => ({
  useAlerts: () => mockUseAlerts(),
}))

vi.mock('../hooks/useReducedMotion.js', () => ({
  useReducedMotion: () => mockUseReducedMotion(),
}))

vi.mock('framer-motion', async () => {
  const actual = await vi.importActual<typeof import('framer-motion')>('framer-motion')
  return {
    ...actual,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  }
})

beforeEach(() => {
  // Mock localStorage for ResponderNotice
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value)
    },
    removeItem: (key: string) => {
      storage.delete(key)
    },
  })
})

function renderShell(
  pathname = '/',
  opts?: {
    home?: boolean
    offline?: boolean
    queueCount?: number
    unreadAlerts?: number
    alerts?: {
      id: string
      title: string
      body: string
      severity: 'info' | 'low' | 'medium' | 'high' | 'critical'
      publishedAt: number
      publishedBy: string
    }[]
    activeReports?: {
      publicRef: string
      reportType: string
      severity: string
      lat: number
      lng: number
      submittedAt: number
      status: string
      municipalityLabel: string
    }[]
  },
) {
  const {
    activeReports = [],
    alerts = [],
    home = false,
    offline = false,
    queueCount = 0,
    unreadAlerts = 0,
  } = opts ?? {}

  mockUseOfflineQueueCount.mockReturnValue({
    isOnline: !offline,
    queueCount,
  })
  mockUseUIStore.mockReturnValue({
    navDirection: 'forward' as const,
    setNavDirection: vi.fn(),
  })
  mockUseMyActiveReports.mockReturnValue({ reports: activeReports, loading: false })
  mockUseAlertReadState.mockReturnValue({
    isUnread: () => unreadAlerts > 0,
    unreadCount: () => unreadAlerts,
    markAsRead: vi.fn(),
  })
  mockUseAlerts.mockReturnValue({ alerts })
  mockUseReducedMotion.mockReturnValue(false)

  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: (
          <CitizenShell>
            <Outlet />
          </CitizenShell>
        ),
        children: [
          { index: true, element: home ? <HomeTab /> : <div>Map content</div> },
          { path: 'report', element: <div>Report content</div> },
          { path: 'feed', element: <div>Feed content</div> },
          { path: 'alerts', element: <div>Alerts content</div> },
        ],
      },
    ],
    { initialEntries: [pathname] },
  )

  return render(<RouterProvider router={router} />)
}

describe('CitizenShell', () => {
  it('renders the fixed chrome and active tab', () => {
    renderShell('/')
    expect(screen.getByRole('navigation')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /home/i })).toHaveAttribute('aria-current', 'page')
  })

  it('feeds Home from the shell-owned alert and report sources', () => {
    renderShell('/', {
      alerts: [
        {
          id: 'alert-1',
          title: 'Flood alert',
          body: 'Stay alert near waterways.',
          severity: 'high',
          publishedAt: Date.now() - 60_000,
          publishedBy: 'admin-1',
        },
      ],
      activeReports: [
        {
          publicRef: 'a1b2c3d4',
          reportType: 'flood',
          severity: 'high',
          lat: 14.11,
          lng: 122.95,
          submittedAt: Date.now() - 120_000,
          status: 'awaiting_verify',
          municipalityLabel: 'Daet',
        },
      ],
      home: true,
      unreadAlerts: 1,
    })

    expect(screen.getByTestId('home-alert-badge')).toHaveTextContent('1')
    expect(screen.getByRole('heading', { level: 1, name: 'Flood alert' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /your report/i })).toHaveAttribute(
      'href',
      '/track/a1b2c3d4',
    )
    // The alert already leads Home: a popup saying the same would only be in the way.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps the report FAB a single tab stop', () => {
    renderShell('/')

    // framer-motion makes any element with whileTap/whileHover focusable, so
    // a gesture on the icon wrapper adds an empty, unlabeled Tab stop.
    const fab = screen.getByRole('button', { name: 'Report' })
    expect(fab.querySelectorAll('[tabindex]:not([tabindex="-1"])')).toHaveLength(0)
  })

  it('navigates to report and feed tabs', async () => {
    renderShell('/')
    fireEvent.click(screen.getByRole('button', { name: /report/i }))
    await waitFor(() => {
      expect(screen.getByText('Report content')).toBeInTheDocument()
    })
    expect(screen.getByText('Report content')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /feed/i }))
    await waitFor(() => {
      expect(screen.getByText('Feed content')).toBeInTheDocument()
    })
  })

  it('shows offline banner when navigatorOnline is false', () => {
    renderShell('/', { offline: true, queueCount: 3 })
    expect(screen.getByText('No internet. 3 reports are waiting to send.')).toBeInTheDocument()
  })

  it('hides offline banner when online', () => {
    renderShell('/')
    expect(screen.queryByText(/no internet/i)).not.toBeInTheDocument()
  })

  const assignedReport = {
    publicRef: 'a1b2c3d4',
    reportType: 'flood',
    severity: 'high',
    lat: 14.11,
    lng: 122.95,
    submittedAt: 1713350400000,
    status: 'assigned',
    municipalityLabel: 'Daet',
  }

  it('says once per report that responders are on their way', () => {
    const { unmount } = renderShell('/', { activeReports: [assignedReport] })
    const dialog = screen.getByRole('dialog', { name: /responders are on their way/i })
    expect(dialog).toHaveTextContent('Flood in Daet has been assigned to responders.')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    unmount()

    // The next visit stays quiet about it, but not about another report.
    renderShell('/', {
      activeReports: [
        assignedReport,
        { ...assignedReport, publicRef: 'e5f6a7b8', reportType: 'fire', status: 'en_route' },
      ],
    })
    expect(screen.getByRole('dialog')).toHaveTextContent('Fire in Daet')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each(['new', 'awaiting_verify', 'resolved'])(
    'does not interrupt for a %s report',
    (status) => {
      renderShell('/', { activeReports: [{ ...assignedReport, status }] })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    },
  )

  const floodAlert = {
    id: 'alert-1',
    title: 'Flood Alert',
    body: 'Responders are on their way to low-lying areas.',
    severity: 'high' as const,
    publishedAt: Date.now() - 60_000,
    publishedBy: 'admin-1',
  }

  it('explains a wind signal in the notification itself', () => {
    renderShell('/feed', {
      alerts: [{ ...floodAlert, title: 'Signal No. 2 in Daet' }],
      unreadAlerts: 1,
    })
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'What Signal No. 2 wind can doBranches can break. Roof sheets can come loose.Tie down loose things and boats.',
    )
  })

  it('shows a centered modal notification for a new alert', () => {
    renderShell('/feed', { alerts: [floodAlert], unreadAlerts: 1 })

    const dialog = screen.getByRole('dialog', { name: /flood alert/i })
    expect(dialog).toHaveTextContent('Responders are on their way')
  })

  it.each([
    ['already read', '/feed', floodAlert, 0],
    ['two days old', '/feed', { ...floodAlert, publishedAt: Date.now() - 48 * 3_600_000 }, 1],
    ['received while writing a report', '/report', floodAlert, 1],
    ['already on screen in Alerts', '/alerts', floodAlert, 1],
  ])('does not interrupt with an alert that is %s', (_, pathname, alert, unreadAlerts) => {
    renderShell(pathname, { alerts: [alert], unreadAlerts })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('CitizenShell in Filipino', () => {
  beforeEach(() => {
    setLanguage('fil')
  })
  afterEach(() => {
    setLanguage('en')
  })

  it('labels the bottom navigation in Filipino', () => {
    renderShell('/')
    const nav = screen.getByRole('navigation', { name: 'Pangunahing nabigasyon' })
    expect(nav).toHaveAttribute('lang', 'fil')
    expect(screen.getByRole('button', { name: /tahanan/i })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Mag-ulat' })).toBeInTheDocument()
    expect(screen.getByText('Mapa')).toBeInTheDocument()
    expect(screen.getByText('Lumaktaw sa pangunahing nilalaman')).toBeInTheDocument()
  })

  it('shows the offline banner in Filipino', () => {
    renderShell('/', { offline: true, queueCount: 3 })
    expect(
      screen.getByText('Walang internet. 3 ulat ang naghihintay maipadala.'),
    ).toBeInTheDocument()
  })

  it('tells the responder notice in Filipino', () => {
    renderShell('/', {
      activeReports: [
        {
          publicRef: 'a1b2c3d4',
          reportType: 'flood',
          severity: 'high',
          lat: 14.11,
          lng: 122.95,
          submittedAt: 1713350400000,
          status: 'assigned',
          municipalityLabel: 'Daet',
        },
      ],
    })

    const dialog = screen.getByRole('dialog', { name: 'Papunta na ang mga responder' })
    expect(dialog).toHaveTextContent('Naitalaga na sa mga responder ang Baha sa Daet.')
    expect(screen.getByRole('button', { name: 'Tingnan ang ulat' })).toBeInTheDocument()
  })
})
