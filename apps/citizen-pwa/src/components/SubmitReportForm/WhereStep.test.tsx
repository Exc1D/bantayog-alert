import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Step2Data } from './useReportWizard.js'
import { WhereStep } from './WhereStep.js'

const getCurrentPosition = vi.fn()

function phoneIsAt(latitude: number, longitude: number) {
  getCurrentPosition.mockImplementation((found: (position: unknown) => void) => {
    found({ coords: { latitude, longitude } })
  })
}

function renderStep(initial?: Step2Data) {
  const onNext = vi.fn<(data: Step2Data) => void>()
  render(
    <MemoryRouter>
      <WhereStep {...(initial ? { initial } : {})} onNext={onNext} onBack={vi.fn()} />
    </MemoryRouter>,
  )
  return { onNext }
}

const tap = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const goOn = () => screen.getByRole('button', { name: 'Continue' })
const typePhone = (value: string) => {
  fireEvent.change(screen.getByLabelText('Your mobile number'), { target: { value } })
}

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  localStorage.clear()
  vi.stubGlobal('navigator', { userAgent: 'test', geolocation: { getCurrentPosition } })
  phoneIsAt(14.114, 122.957)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('WhereStep', () => {
  it('finds the phone by itself, then asks only how close it is', async () => {
    const { onNext } = renderStep()
    expect(await screen.findByText('Found you, near Daet.')).toBeInTheDocument()
    expect(screen.getByText('Where is it? Tap one.')).toBeInTheDocument()
    tap('Right where I am')
    expect(screen.getByText('Type your mobile number.')).toBeInTheDocument()
    typePhone('123')
    expect(screen.getByText(/That number looks wrong/)).toBeInTheDocument()
    typePhone('0917 123 4567')
    fireEvent.click(goOn())
    expect(onNext).toHaveBeenCalledWith({
      location: { lat: 14.114, lng: 122.957 },
      locationMethod: 'gps',
      locationConfidence: 'exact',
      reporterMsisdn: '+639171234567',
    })
  })

  it('asks for the town when the phone will not share its location', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    getCurrentPosition.mockImplementation((_found: unknown, failed: (err: unknown) => void) => {
      failed({ code: 1 })
    })
    const { onNext } = renderStep()
    expect(
      await screen.findByText('Your phone did not share its location. Pick the town.'),
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Town'), { target: { value: 'daet' } })
    fireEvent.change(screen.getByLabelText('Barangay'), { target: { value: 'Bagasbas' } })
    typePhone('09171234567')
    fireEvent.click(goOn())
    expect(onNext.mock.lastCall?.[0]).toMatchObject({
      locationMethod: 'manual',
      municipalityId: 'daet',
      barangayId: 'Bagasbas',
    })
  })

  // The server refuses a report placed outside the province, but only after it is sent.
  it('does not let a phone outside the province place the report there', async () => {
    phoneIsAt(14.6, 120.98)
    renderStep()
    expect(await screen.findByText(/outside Camarines Norte/)).toBeInTheDocument()
    typePhone('09171234567')
    expect(goOn()).toHaveAttribute('aria-disabled', 'true')
    fireEvent.change(screen.getByLabelText('Town'), { target: { value: 'labo' } })
    expect(goOn()).toHaveAttribute('aria-disabled', 'false')
  })

  it('leaves the phone alone when the person said not to look, until they ask', () => {
    localStorage.setItem('bantayog_location_auto', 'false')
    renderStep()
    expect(getCurrentPosition).not.toHaveBeenCalled()
    tap('Close to me')
    expect(getCurrentPosition).toHaveBeenCalledOnce()
  })

  it('comes back with every answer still there', () => {
    renderStep({
      location: { lat: 14.1, lng: 122.8 },
      locationMethod: 'manual',
      locationConfidence: 'manual',
      municipalityId: 'labo',
      municipalityLabel: 'Labo',
      barangayId: 'Fundado',
      nearestLandmark: 'chapel',
      reporterMsisdn: '+639171234567',
    })
    expect(screen.getByRole('button', { name: 'Somewhere else' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByLabelText('Town')).toHaveValue('labo')
    expect(screen.getByLabelText('Barangay')).toHaveValue('Fundado')
    expect(screen.getByLabelText('What is it near?')).toHaveValue('chapel')
    expect(goOn()).toHaveAttribute('aria-disabled', 'false')
  })
})
