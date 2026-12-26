import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { setLanguage } from '../../hooks/useLanguage.js'
import { FastReport } from './FastReport.js'
import type { Step1Data, Step2Data } from './useReportWizard.js'
import type { FastReportPreset } from './useReportScreens.js'

const getCurrentPosition = vi.fn()

function renderFast(
  props: { preset?: FastReportPreset; isSubmitting?: boolean; hasError?: boolean } = {},
) {
  const onSubmit = vi.fn<(step1: Step1Data, step2: Step2Data) => void>()
  const view = render(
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
  return { ...view, onSubmit }
}

const send = () => screen.getByRole('button', { name: 'Send to MDRRMO' })

const tap = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
}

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
  it('offers a call to 911 before any question, and beside Send', () => {
    renderFast()
    const [call, stickyCall] = screen.getAllByRole('link', { name: /Call 911/ })
    if (!call) throw new Error('no 911 link')
    expect(stickyCall?.nextElementSibling).toBe(send())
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

  it('needs only where they are and consent when the phone knows its number', async () => {
    sessionStorage.setItem('bantayog.reporter.msisdn', '09171234567')
    const { onSubmit } = renderFast()
    await screen.findByText('Found you, near Daet.')
    tap('Close to me')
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
    expect(screen.getByText('Where are they? Tap one.')).toBeInTheDocument()
    tap('Right where I am')
    expect(screen.getByText('Type your mobile number.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your mobile number'), {
      target: { value: '09171234567' },
    })
    expect(screen.getByText('Tick the box above, then send.')).toBeInTheDocument()
    expect(send()).toHaveAttribute('aria-disabled', 'true')
  })

  it('takes a tap on Send to the question still open, and sends nothing', async () => {
    const { onSubmit } = renderFast()
    fireEvent.click(send())
    expect(screen.getByRole('button', { name: 'Right where I am' })).toHaveFocus()
    await screen.findByText('Found you, near Daet.')
    tap('Close to me')
    fireEvent.click(send())
    expect(screen.getByLabelText('Your mobile number')).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('still has every answer after the phone reloads the page, but not the consent', () => {
    const { unmount } = renderFast()
    tap('Close to me')
    fireEvent.change(screen.getByLabelText('Your mobile number'), {
      target: { value: '09171234567' },
    })
    fireEvent.change(screen.getByLabelText('How many people need help?'), {
      target: { value: '4' },
    })
    unmount()

    renderFast()
    expect(screen.getByRole('button', { name: 'Close to me' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByLabelText('How many people need help?')).toHaveValue(4)
    expect(screen.getByLabelText('Your mobile number')).toHaveValue('09171234567')
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })

  it('carries what rescuers can use into the report', async () => {
    sessionStorage.setItem('bantayog.reporter.msisdn', '09171234567')
    const { onSubmit } = renderFast()
    await screen.findByText('Found you, near Daet.')
    tap('Right where I am')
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
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sino ang tutulungan?')
    expect(screen.getByRole('button', { name: 'Ipadala sa MDRRMO' })).toBeInTheDocument()
  })
})
