import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../../hooks/useLanguage.js'
import type { UseGpsLocationResult } from '../../hooks/useGpsLocation.js'
import { Step2WhoWhere } from './Step2WhoWhere.js'

const gpsMock = vi.hoisted(() => vi.fn<() => UseGpsLocationResult>())
vi.mock('../../hooks/useGpsLocation', () => ({ useGpsLocation: gpsMock }))

function gpsState(overrides: Partial<UseGpsLocationResult> = {}): UseGpsLocationResult {
  return {
    location: { lat: 14.1122, lng: 122.9553 },
    locationMethod: 'gps',
    isLoading: false,
    locationError: null,
    attemptGps: vi.fn().mockResolvedValue(undefined),
    resetGps: vi.fn(),
    setLocationMethod: vi.fn(),
    ...overrides,
  }
}

describe('Step2WhoWhere in Filipino', () => {
  beforeEach(() => {
    sessionStorage.clear()
    gpsMock.mockReturnValue(gpsState())
    setLanguage('fil')
  })

  afterEach(() => {
    setLanguage('en')
  })

  it('labels the screen and shows contact errors in Filipino', async () => {
    const onNext = vi.fn()
    render(<Step2WhoWhere onNext={onNext} onBack={vi.fn()} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Lokasyon at Contact' })).toBeVisible()
    expect(screen.getByText('Hakbang 2 sa 3')).toBeInTheDocument()
    expect(screen.getByLabelText(/ang iyong pangalan/i)).toBeInTheDocument()
    // The English label's Filipino gloss is not repeated when the label already is Filipino.
    expect(screen.queryByText('/ Pangalan')).toBeNull()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Suriin ang Ulat' }))

    expect(onNext).not.toHaveBeenCalled()
    expect(screen.getByText('Ilagay ang iyong pangalan.')).toBeInTheDocument()
  })

  it('explains a denied GPS permission in Filipino and offers the manual path', () => {
    gpsMock.mockReturnValue(
      gpsState({ location: null, locationMethod: 'gps', locationError: 'gps.denied' }),
    )
    render(<Step2WhoWhere onNext={vi.fn()} onBack={vi.fn()} />)

    expect(
      screen.getByText('Hindi pinayagan ang lokasyon. Pumili na lang ng munisipyo.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lumipat sa manual na lokasyon' })).toBeVisible()
  })
})
