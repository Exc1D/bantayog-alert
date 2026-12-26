import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { setLanguage } from '../../hooks/useLanguage.js'
import { FastReport } from './FastReport.js'
import type { FastReportPreset, Step1Data, Step2Data } from './useReportWizard.js'

const getCurrentPosition = vi.fn()

function renderFast(
  props: { preset?: FastReportPreset; isSubmitting?: boolean; hasError?: boolean } = {},
) {
  const onSubmit = vi.fn<(step1: Step1Data, step2: Step2Data) => void>()
  render(
    <MemoryRouter>
      <FastReport
        preset="trapped"
        isSubmitting={false}
        hasError={false}
        onBack={vi.fn()}
        {...props}
        onSubmit={onSubmit}
      />
    </MemoryRouter>,
  )
  return { onSubmit }
}

const send = () => screen.getByRole('button', { name: 'Send to MDRRMO' })

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  vi.stubGlobal('navigator', { userAgent: 'test', geolocation: { getCurrentPosition } })
  getCurrentPosition.mockImplementation((found: (position: unknown) => void) => {
    found({ coords: { latitude: 14.114, longitude: 122.957 } })
  })
})

afterEach(() => {
  setLanguage('en')
  vi.unstubAllGlobals()
})

describe('FastReport', () => {
  it('offers a call to 911 before any question', () => {
    renderFast()
    const call = screen.getByRole('link', { name: 'Call 911' })
    expect(call).toHaveAttribute('href', 'tel:911')
    const firstQuestion = screen.getByText('Trapped, hurt, or both?')
    expect(call.compareDocumentPosition(firstQuestion)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('starts with the answer that opened it', () => {
    renderFast({ preset: 'injured' })
    expect(screen.getByRole('button', { name: 'Someone is hurt' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Someone is trapped' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('needs only consent when the phone knows where it is and its number', async () => {
    sessionStorage.setItem('bantayog.reporter.msisdn', '09171234567')
    const { onSubmit } = renderFast()
    await screen.findByText('Found you, near Daet.')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(send())
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ peopleTrapped: true, reportType: 'other' }),
      expect.objectContaining({
        locationConfidence: 'approximate',
        reporterMsisdn: '+639171234567',
      }),
    )
  })

  it('says what is still missing, one thing at a time', async () => {
    renderFast()
    await screen.findByText('Found you, near Daet.')
    expect(screen.getByText('Type your mobile number.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your mobile number'), {
      target: { value: '09171234567' },
    })
    expect(screen.getByText('Tick the box, then send.')).toBeInTheDocument()
    expect(send()).toBeDisabled()
  })

  it('carries what rescuers can use into the report', async () => {
    sessionStorage.setItem('bantayog.reporter.msisdn', '09171234567')
    const { onSubmit } = renderFast()
    await screen.findByText('Found you, near Daet.')
    fireEvent.change(screen.getByLabelText('How many people need help?'), {
      target: { value: '4' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Typhoon' }))
    fireEvent.change(screen.getByLabelText('Anything rescuers should know?'), {
      target: { value: 'dog too' },
    })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(send())
    expect(onSubmit.mock.lastCall?.[0]).toMatchObject({
      reportType: 'typhoon',
      urgencyReason: 'dog too',
      rescue: { peopleNeedingHelp: 4 },
    })
  })

  it('cannot be left while the report is being saved', () => {
    renderFast({ isSubmitting: true })
    expect(screen.getByRole('button', { name: 'Go back' })).toBeDisabled()
  })

  it('says the report was not sent when it could not be saved', () => {
    renderFast({ hasError: true })
    expect(screen.getByRole('alert')).toHaveTextContent('it was not sent')
  })

  it('speaks Filipino', () => {
    setLanguage('fil')
    renderFast()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Sino ang kailangan ng tulong?',
    )
    expect(screen.getByRole('button', { name: 'Ipadala sa MDRRMO' })).toBeInTheDocument()
  })
})
