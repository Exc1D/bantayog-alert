import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicIncident } from './MapTab/types.js'
import { setLanguage } from '../hooks/useLanguage.js'
import { IncidentDetailPage } from './IncidentDetailPage.js'

const useIncidentMock = vi.hoisted(() => vi.fn())
vi.mock('../hooks/useIncident.js', () => ({ useIncident: useIncidentMock }))

const incident = {
  id: 'incident-1',
  reportType: 'flood',
  severity: 'high',
  status: 'verified',
  barangayId: 'Lag-on',
  municipalityLabel: 'Daet',
  publicLocation: { lat: 14.11, lng: 122.95 },
  submittedAt: Date.now() - 5 * 60_000,
} satisfies PublicIncident

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/incidents/incident-1']}>
      <Routes>
        <Route path="/incidents/:id" element={<IncidentDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  useIncidentMock.mockReset()
})

describe('IncidentDetailPage', () => {
  it('shows the incident with registry hazard, severity and status labels', () => {
    useIncidentMock.mockReturnValue({ incident, loading: false, error: null })
    renderPage()

    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Flood')
    expect(screen.getByText('HIGH')).toBeInTheDocument()
    expect(screen.getByText('Verified')).toBeInTheDocument()
    expect(screen.getByText('Lag-on, Daet')).toBeInTheDocument()
    expect(screen.getByText('5 minutes ago')).toBeInTheDocument()
  })

  it('says when the incident is not public', () => {
    useIncidentMock.mockReturnValue({ incident: null, loading: false, error: null })
    renderPage()

    expect(screen.getByText('Incident not found')).toBeInTheDocument()
  })
})

describe('IncidentDetailPage in Filipino', () => {
  beforeEach(() => {
    setLanguage('fil')
  })
  afterEach(() => {
    setLanguage('en')
  })

  it('reads the incident in Filipino', () => {
    useIncidentMock.mockReturnValue({ incident, loading: false, error: null })
    const { container } = renderPage()

    expect(container.firstElementChild).toHaveAttribute('lang', 'fil')
    expect(screen.getByText('Detalye ng Insidente')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Baha')
    expect(screen.getByText('MATAAS')).toBeInTheDocument()
    expect(screen.getByText('Beripikado')).toBeInTheDocument()
    expect(screen.getByText('Lokasyon')).toBeInTheDocument()
    expect(screen.getByText('5 minuto na ang nakalipas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bumalik' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Mag-ulat ng katulad na insidente sa malapit/ }),
    ).toBeInTheDocument()
  })

  it('says loading and errors in Filipino without the English gloss', () => {
    useIncidentMock.mockReturnValue({ incident: null, loading: false, error: new Error('x') })
    renderPage()

    expect(screen.getByRole('alert')).toHaveTextContent('Hindi makuha ang ulat na ito.')
    expect(screen.queryByText('Could not load incident')).not.toBeInTheDocument()
  })
})
