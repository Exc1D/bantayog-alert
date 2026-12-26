import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { MyReport } from '../MapTab/types.js'

const { mockReports, mockHistory, mockError, mockCancelReport, mockDeleteReport } = vi.hoisted(
  () => ({
    mockCancelReport: vi.fn().mockResolvedValue(undefined),
    mockDeleteReport: vi.fn().mockResolvedValue(undefined),
    mockReports: { current: [] as MyReport[] },
    mockHistory: { current: [] as { status: string; at: number }[] },
    mockError: { current: null as string | null },
  }),
)

vi.mock('../../hooks/useMyActiveReports.js', () => ({
  useMyActiveReports: () => ({
    reports: mockReports.current,
    loading: false,
    status: 'ready',
    error: mockError.current,
    retry: vi.fn(),
  }),
}))
vi.mock('../../hooks/useReportHistory.js', () => ({
  useReportHistory: () => mockHistory.current,
}))

vi.mock('../../services/callables.js', () => ({
  cancelReport: (id: string) => mockCancelReport(id) as unknown,
}))
vi.mock('../../services/localForageReports.js', () => ({
  deleteReport: (ref: string) => mockDeleteReport(ref) as unknown,
}))

import { ResponseThread } from './index.js'
import { setLanguage } from '../../hooks/useLanguage.js'

const flood: MyReport = {
  publicRef: 'ABC123DE',
  reportType: 'flood',
  severity: 'high',
  lat: 14.1,
  lng: 122.9,
  submittedAt: 1_713_350_000_000,
  status: 'assigned',
}

function renderThread() {
  return render(
    <MemoryRouter initialEntries={['/reports/ABC123DE']}>
      <Routes>
        <Route path="/reports/:id" element={<ResponseThread />} />
        <Route path="/profile" element={<p>Profile</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockReports.current = [flood]
  mockHistory.current = []
  mockError.current = null
})

describe('ResponseThread', () => {
  it('shows when the MDRRMO saw the report and when a responder was assigned', () => {
    mockHistory.current = [
      { status: 'awaiting_verify', at: flood.submittedAt + 120_000 },
      { status: 'assigned', at: flood.submittedAt + 360_000 },
    ]
    renderThread()

    expect(screen.getByRole('heading', { name: 'Seen by MDRRMO' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Responder assigned' })).toBeInTheDocument()
    const times = [...document.querySelectorAll('time')].map((el) => el.getAttribute('datetime'))
    expect(times).toContain(new Date(flood.submittedAt + 120_000).toISOString())
    expect(times).toContain(new Date(flood.submittedAt + 360_000).toISOString())
  })

  it('says without internet that the status is the last one it has', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    renderThread()
    expect(screen.getByRole('status')).toHaveTextContent(
      'No internet. This is the last update I have',
    )
    vi.restoreAllMocks()
  })

  it('tells a flood reporter what to do while help is coming, after the call-911 line', () => {
    renderThread()

    const guide = screen.getByRole('region', { name: /while you wait/i })
    expect(guide).toHaveTextContent(/highest floor/i)
    const call = screen.getByRole('link', { name: 'Call 911' })
    expect(call.compareDocumentPosition(guide)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('keeps the advice when the report was merged into another one, which is still open', () => {
    mockReports.current = [{ ...flood, status: 'merged_as_duplicate' }]
    renderThread()

    expect(screen.getByRole('region', { name: /while you wait/i })).toBeInTheDocument()
  })

  it('drops the advice once the reporter withdrew the report', () => {
    mockReports.current = [{ ...flood, status: 'cancelled' }]
    renderThread()

    expect(screen.queryByRole('region', { name: /while you wait/i })).not.toBeInTheDocument()
  })

  it('drops the waiting advice once the report is resolved', () => {
    mockReports.current = [{ ...flood, status: 'resolved' }]
    renderThread()

    expect(screen.queryByRole('region', { name: /while you wait/i })).not.toBeInTheDocument()
  })
})

describe('Withdrawing a report', () => {
  const withdrawable: MyReport = { ...flood, id: 'report-1', status: 'awaiting_verify' }

  it('withdraws it after asking, then goes back to Profile', async () => {
    mockReports.current = [withdrawable]
    renderThread()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }))
    expect(mockCancelReport).not.toHaveBeenCalled()
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Withdraw report' }),
    )
    expect(await screen.findByText('Profile')).toBeInTheDocument()
    expect(mockCancelReport).toHaveBeenCalledWith('report-1')
    expect(mockDeleteReport).toHaveBeenCalledWith('ABC123DE')
  })

  it.each([
    ['responders have taken it up', { ...withdrawable, status: 'assigned' as const }],
    ['the server has not told us its id', { ...flood, status: 'new' as const }],
  ])('is not offered once %s', (_, report) => {
    mockReports.current = [report]
    renderThread()
    expect(screen.queryByRole('button', { name: 'Withdraw report' })).not.toBeInTheDocument()
  })
})

describe('ResponseThread in Filipino', () => {
  beforeEach(() => {
    setLanguage('fil')
  })

  afterEach(() => {
    setLanguage('en')
  })

  it('tells the reporter where help stands, and what to do meanwhile, in Filipino', () => {
    mockHistory.current = [{ status: 'awaiting_verify', at: flood.submittedAt + 120_000 }]
    renderThread()

    expect(screen.getByText(/Ulat ng Baha/)).toHaveTextContent('ABC123DE')
    expect(
      screen.getByRole('heading', { level: 1, name: 'May naitalagang responder' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Nakita na ng MDRRMO' })).toBeInTheDocument()

    const guide = screen.getByRole('region', { name: 'Habang naghihintay' })
    expect(guide).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tumawag sa 911' })).toBeInTheDocument()
    expect(document.querySelector('main[lang="fil"]')).not.toBeNull()
  })

  it('says a missing report is not found, in Filipino', () => {
    mockReports.current = []
    renderThread()

    expect(screen.getByRole('heading', { name: 'Hindi ko makita ang ulat' })).toBeInTheDocument()
  })

  it('says reports could not load, in Filipino', () => {
    mockReports.current = []
    mockError.current = "We can't load your reports right now"
    renderThread()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Hindi makuha ang iyong mga ulat ngayon',
    )
  })
})
