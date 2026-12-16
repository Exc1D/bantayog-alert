import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { MyReport } from '../MapTab/types.js'

const { mockReports, mockHistory } = vi.hoisted(() => ({
  mockReports: { current: [] as MyReport[] },
  mockHistory: { current: [] as { status: string; at: number }[] },
}))

vi.mock('../../hooks/useMyActiveReports.js', () => ({
  useMyActiveReports: () => ({
    reports: mockReports.current,
    loading: false,
    status: 'ready',
    error: null,
    retry: vi.fn(),
  }),
}))
vi.mock('../../hooks/useReportHistory.js', () => ({
  useReportHistory: () => mockHistory.current,
}))

import { ResponseThread } from './index.js'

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
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  mockReports.current = [flood]
  mockHistory.current = []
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
  })

  it('tells a flood reporter what to do while help is coming, after the call-911 line', () => {
    renderThread()

    const guide = screen.getByRole('region', { name: /while you wait/i })
    expect(guide).toHaveTextContent(/call 911/i)
    expect(guide).toHaveTextContent(/highest floor/i)
  })

  it('drops the waiting advice once the report is resolved', () => {
    mockReports.current = [{ ...flood, status: 'resolved' }]
    renderThread()

    expect(screen.queryByRole('region', { name: /while you wait/i })).not.toBeInTheDocument()
  })
})
