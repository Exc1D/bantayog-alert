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
    const times = [...document.querySelectorAll('time')].map((el) => el.getAttribute('datetime'))
    expect(times).toContain(new Date(flood.submittedAt + 120_000).toISOString())
    expect(times).toContain(new Date(flood.submittedAt + 360_000).toISOString())
  })

  it('tells a flood reporter what to do while help is coming, after the call-911 line', () => {
    renderThread()

    const guide = screen.getByRole('region', { name: /while you wait/i })
    const text = guide.textContent
    expect(text).toMatch(/call 911/i)
    expect(text).toMatch(/highest floor/i)
    expect(text.search(/call 911/i)).toBeLessThan(text.search(/highest floor/i))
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
