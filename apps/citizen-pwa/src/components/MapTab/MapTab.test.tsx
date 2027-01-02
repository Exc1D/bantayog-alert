import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { MyReport, PublicIncident } from './types.js'

const { mockCancelReport, mockDeleteReport, mockToast, mockAlerts, mockIncidents, mockReports } =
  vi.hoisted(() => ({
    mockCancelReport: vi.fn(),
    mockDeleteReport: vi.fn(),
    mockToast: vi.fn(),
    mockAlerts: vi.fn(),
    mockIncidents: vi.fn(),
    mockReports: vi.fn(),
  }))

vi.mock('../../hooks/usePublicIncidents.js', () => ({
  usePublicIncidents: (filters: unknown) => mockIncidents(filters) as unknown,
}))
vi.mock('../../hooks/useMyActiveReports.js', () => ({
  useMyActiveReports: () => ({ reports: mockReports() as MyReport[] }),
}))
vi.mock('../../hooks/useAlerts.js', () => ({ useAlerts: () => mockAlerts() as unknown }))
vi.mock('../../services/callables.js', () => ({
  cancelReport: (...args: unknown[]) => mockCancelReport(...args) as unknown,
}))
vi.mock('../../services/localForageReports.js', () => ({
  deleteReport: (...args: unknown[]) => mockDeleteReport(...args) as unknown,
}))
vi.mock('../../hooks/useToast.js', () => ({ useToast: () => ({ toast: mockToast }) }))
vi.mock('../../hooks/useReducedMotion.js', () => ({ useReducedMotion: () => true }))

const town = vi.hoisted<{ record: unknown }>(() => ({ record: {} }))
vi.mock('../../hooks/useTownRecord.js', () => ({
  useTownRecord: (id: string | undefined) => (id ? town.record : undefined),
}))

import { MapTab } from './index.js'
import { setHomeTown } from '../../hooks/useHomeTown.js'
import { setLanguage } from '../../hooks/useLanguage.js'

const mine: MyReport = {
  publicRef: 'FL-2024-001',
  reportType: 'flood',
  severity: 'high',
  lat: 14.1115,
  lng: 122.9558,
  submittedAt: Date.now() - 60_000,
  status: 'new',
  municipalityLabel: 'Daet',
  id: 'report-id-123',
}

const incident: PublicIncident = {
  id: 'inc-1',
  reportType: 'fire',
  severity: 'medium',
  status: 'verified',
  barangayId: 'Bagasbas',
  municipalityLabel: 'Daet',
  publicLocation: { lat: 14.13, lng: 122.98 },
  submittedAt: Date.now() - 10 * 60_000,
}

function setIncidents(incidents: PublicIncident[], overrides: Record<string, unknown> = {}) {
  mockIncidents.mockReturnValue({
    incidents,
    isComplete: true,
    checkedAt: Date.now(),
    loading: false,
    error: null,
    ...overrides,
  })
}

function renderMap(path = '/map') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MapTab />
    </MemoryRouter>,
  )
}

/** Leaflet itself runs here: a pin is found by its name and tapped. */
function tapPin(name: string) {
  fireEvent.click(screen.getByTitle(name))
}

beforeEach(() => {
  vi.clearAllMocks()
  town.record = {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()
      disconnect = vi.fn()
    },
  )
  setHomeTown('daet')
  mockCancelReport.mockResolvedValue(undefined)
  mockDeleteReport.mockResolvedValue(undefined)
  mockAlerts.mockReturnValue({ alerts: [], loading: false, error: null })
  mockReports.mockReturnValue([])
  setIncidents([])
})

afterEach(() => {
  setLanguage('en')
  vi.unstubAllGlobals()
})

describe('MapTab', () => {
  it('sums up the town this phone watches, in the same words as Home', () => {
    renderMap()
    expect(mockIncidents).toHaveBeenLastCalledWith({ municipality: 'Daet' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('No active reports in Daet')
  })

  it('opens on the town in the link, and moves when another is chosen', () => {
    renderMap('/map?municipality=Labo')
    expect(mockIncidents).toHaveBeenLastCalledWith({ municipality: 'Labo' })
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by municipality' }), {
      target: { value: 'vinzons' },
    })
    expect(mockIncidents).toHaveBeenLastCalledWith({ municipality: 'Vinzons' })
  })

  it('does not call the town quiet before everything has been checked', () => {
    mockAlerts.mockReturnValue({ alerts: [], loading: true, error: null })
    const { unmount } = renderMap()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Checking Daet')
    unmount()

    mockAlerts.mockReturnValue({ alerts: [], loading: false, error: null })
    setIncidents([], { error: new Error('offline') })
    renderMap()
    expect(screen.queryByText(/No active reports/)).not.toBeInTheDocument()
  })

  it('names the official alert next door, so a calm map does not mislead', () => {
    mockAlerts.mockReturnValue({
      alerts: [
        {
          id: 'a1',
          title: 'Signal No. 3',
          body: 'Stay inside.',
          severity: 'critical',
          municipalityIds: ['daet'],
          publishedAt: Date.now() - 60_000,
        },
      ],
      loading: false,
      error: null,
    })
    setHomeTown('vinzons')
    renderMap()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('No active reports')
    expect(
      screen.getByRole('link', { name: 'Official alert in Daet Signal No. 3' }),
    ).toHaveAttribute('href', '/alerts')
  })

  it('tells everything about a pin in one tap, and offers a report of the same kind', () => {
    setIncidents([incident])
    renderMap()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Fire in Daet')

    tapPin('Fire')
    const card = screen.getByRole('region', { name: 'Fire' })
    expect(card).toHaveTextContent('Bagasbas, Daet')
    expect(card).toHaveTextContent('Reported 10m ago')
    expect(card).toHaveTextContent('Verified')
    expect(screen.getByRole('link', { name: 'Report one near me' })).toHaveAttribute(
      'href',
      '/report?type=fire',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('region', { name: 'Fire' })).not.toBeInTheDocument()
  })

  it('opens the report a link points at, and lists every report as rows', () => {
    setIncidents([incident])
    renderMap('/map?pin=inc-1')
    expect(screen.getByRole('region', { name: 'Fire' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.queryByRole('region', { name: 'Fire' })).not.toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Happening now in Daet' })
    fireEvent.click(within(list).getByRole('link', { name: /Fire/ }))
    expect(screen.getByRole('region', { name: 'Fire' })).toBeInTheDocument()
  })

  it('draws my own report once, even when it is also a public incident', () => {
    mockReports.mockReturnValue([{ ...mine, id: 'inc-1', reportType: 'fire' }])
    setIncidents([incident])
    renderMap()
    expect(screen.queryByTitle('Fire')).not.toBeInTheDocument()
    expect(screen.getByTitle('Your Fire report')).toBeInTheDocument()
  })

  it('survives an old report without a location', () => {
    setIncidents([{ ...incident, publicLocation: null as unknown as { lat: number; lng: number } }])
    renderMap()
    expect(screen.queryByTitle('Fire')).not.toBeInTheDocument()
  })

  it('reads in Filipino', () => {
    setLanguage('fil')
    renderMap()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Walang aktibong ulat')
  })
})

describe('Withdrawing a report from the map', () => {
  it('asks first, then withdraws it on the server and on this phone', async () => {
    mockReports.mockReturnValue([mine])
    renderMap()
    tapPin('Your Flood report')
    expect(screen.getByRole('link', { name: 'View full response' })).toHaveAttribute(
      'href',
      '/track/FL-2024-001',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }))
    const dialog = screen.getByRole('alertdialog')
    expect(mockCancelReport).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(dialog.querySelector('.btn--red')!)
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(mockDeleteReport).toHaveBeenCalledWith('FL-2024-001')
    })
    expect(mockCancelReport).toHaveBeenCalledWith('report-id-123')
    expect(mockToast).toHaveBeenCalledWith(
      'Your report was withdrawn and is no longer active.',
      'success',
    )
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('keeps the report on this phone when the server refuses', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mockCancelReport.mockRejectedValue(new Error('offline'))
    mockReports.mockReturnValue([mine])
    renderMap()
    tapPin('Your Flood report')
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('alertdialog').querySelector('.btn--red')!)
      await Promise.resolve()
    })
    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('Could not withdraw'), 'error')
    expect(mockDeleteReport).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it.each([
    ['staff have verified it', { ...mine, status: 'verified' as const }],
    ['the server has not told us its id', { ...mine, id: undefined }],
  ])('is not offered once %s', (_, report) => {
    mockReports.mockReturnValue([report])
    renderMap()
    tapPin('Your Flood report')
    expect(screen.queryByRole('button', { name: 'Withdraw report' })).not.toBeInTheDocument()
  })
})

describe('closed roads', () => {
  it('stand on the map, and say on a card what we know', () => {
    setHomeTown('daet')
    setIncidents([])
    town.record = {
      roads: {
        b: {
          ...{ name: 'Bagasbas bridge', state: 'closed', updatedAt: Date.now() },
          location: { lat: 14.13, lng: 122.98 },
        },
      },
    }
    renderMap()
    expect(screen.getByText('1 road to watch for.')).toBeInTheDocument()
    tapPin('Bagasbas bridge. Closed. Nobody gets through.')
    const card = screen.getByRole('region', { name: /Bagasbas bridge/ })
    expect(within(card).getByText(/Never drive or walk through a flood/)).toBeInTheDocument()
  })
})
