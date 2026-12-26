import { afterEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DeleteSheet } from './DeleteSheet.js'
import type { MyReport } from './MapTab/types.js'
import { setLanguage } from '../hooks/useLanguage.js'

const report: MyReport = {
  id: 'report-1',
  publicRef: 'FL-001',
  reportType: 'flood',
  severity: 'high',
  lat: 14.1,
  lng: 122.9,
  submittedAt: 1_713_350_000_000,
  status: 'new',
}

function renderSheet(asking: MyReport | null = report) {
  const cancel = vi.fn()
  const confirm = vi.fn().mockResolvedValue(undefined)
  const view = render(<DeleteSheet withdrawal={{ asking, ask: vi.fn(), cancel, confirm }} />)
  return { ...view, cancel, confirm }
}

afterEach(() => {
  setLanguage('en')
})

describe('DeleteSheet', () => {
  it('renders nothing while no report is being asked about', () => {
    expect(renderSheet(null).container.innerHTML).toBe('')
  })

  it('names the report and says what withdrawing does', () => {
    renderSheet()
    const dialog = screen.getByRole('alertdialog', { name: 'Withdraw this report?' })
    expect(dialog).toHaveTextContent('Flood')
    expect(dialog).toHaveTextContent('FL-001')
    expect(dialog).toHaveTextContent('Responders will stop working on it.')
  })

  it('keeps the report, or withdraws it', () => {
    const { cancel, confirm } = renderSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Keep my report' }))
    expect(cancel).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw report' }))
    expect(confirm).toHaveBeenCalledOnce()
  })

  it('reads in Filipino when Filipino is chosen', () => {
    setLanguage('fil')
    renderSheet()
    expect(screen.getByRole('button', { name: 'Huwag bawiin' })).toBeInTheDocument()
    expect(screen.queryByText(/Withdraw this report/i)).not.toBeInTheDocument()
  })
})
