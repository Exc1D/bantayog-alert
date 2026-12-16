import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../../hooks/useLanguage.js'
import type { UseGpsLocationResult } from '../../hooks/useGpsLocation.js'
import { FastReport } from './FastReport.js'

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

function renderFast(props: Partial<Parameters<typeof FastReport>[0]> = {}) {
  const onSubmit = vi.fn()
  const onBack = vi.fn()
  render(<FastReport preset="trapped" onSubmit={onSubmit} onBack={onBack} {...props} />)
  return { onSubmit, onBack, user: userEvent.setup() }
}

describe('FastReport', () => {
  beforeEach(() => {
    sessionStorage.clear()
    gpsMock.mockReturnValue(gpsState())
  })

  afterEach(() => {
    setLanguage('en')
  })

  it('speaks Filipino end to end, errors included, when Filipino is chosen', async () => {
    setLanguage('fil')
    gpsMock.mockReturnValue(gpsState({ locationMethod: 'manual', location: null }))
    const { onSubmit, user } = renderFast()

    expect(screen.getByRole('heading', { level: 1, name: 'Mabilis na ulat' })).toBeInTheDocument()
    expect(document.querySelector('[lang="fil"]')).not.toBeNull()
    expect(screen.getByRole('link', { name: /tumawag sa 911/i })).toHaveAttribute('href', 'tel:911')
    expect(screen.getByRole('button', { name: 'May na-trap' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Baha' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Buntis' })).toBeInTheDocument()
    expect(screen.getByLabelText('Munisipyo')).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: /pumapayag akong ibahagi/i }))
    await user.click(screen.getByRole('button', { name: 'Ipadala sa MDRRMO' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/piliin ang munisipyo/i)
  })

  it('offers a call to 911 as an equal first action, not a footnote', () => {
    renderFast()
    const call = screen.getByRole('link', { name: /call 911/i })
    expect(call).toHaveAttribute('href', 'tel:911')
  })

  it('starts with the answer tapped on the entry card', () => {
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

  it('sends with only consent tapped when GPS and the remembered number are ready', async () => {
    sessionStorage.setItem('bantayog.reporter.msisdn', '0917 123 4567')
    const { onSubmit, user } = renderFast()

    const send = screen.getByRole('button', { name: /send to mdrrmo/i })
    expect(send).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /consent to sharing/i }))
    await user.click(send)

    expect(onSubmit).toHaveBeenCalledTimes(1)
    const [step1, step2] = onSubmit.mock.calls[0] as [unknown, unknown]
    expect(step1).toMatchObject({
      reportType: 'other',
      peopleTrapped: true,
      peopleInjured: false,
      description: 'Fast report: someone is trapped.',
    })
    expect(step2).toMatchObject({
      reporterMsisdn: '+639171234567',
      locationMethod: 'gps',
      locationConfidence: 'approximate',
    })
  })

  it('carries the headcount and notes into the report', async () => {
    const { onSubmit, user } = renderFast()

    await user.click(screen.getByRole('button', { name: 'More people' }))
    await user.click(screen.getByRole('button', { name: 'More people' }))
    await user.click(screen.getByRole('button', { name: 'Flood' }))
    await user.type(screen.getByLabelText(/anything rescuers should know/i), 'two kids')
    await user.type(screen.getByLabelText(/mobile number/i), '09171234567')
    await user.click(screen.getByRole('checkbox', { name: /consent to sharing/i }))
    await user.click(screen.getByRole('button', { name: /send to mdrrmo/i }))

    const [step1] = onSubmit.mock.calls[0] as [Record<string, unknown>]
    expect(step1).toMatchObject({
      reportType: 'flood',
      urgencyReason: 'two kids',
      rescue: { peopleNeedingHelp: 2 },
    })
  })

  it('explains what is missing instead of sending a report rescuers cannot act on', async () => {
    const { onSubmit, user } = renderFast()

    await user.click(screen.getByRole('checkbox', { name: /consent to sharing/i }))
    await user.click(screen.getByRole('button', { name: /send to mdrrmo/i }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/mobile number rescuers can call/i)
    expect(screen.getByLabelText(/mobile number/i)).toHaveFocus()
  })

  it('lets the citizen pick a municipality when GPS is unavailable', async () => {
    gpsMock.mockReturnValue(
      gpsState({
        location: null,
        locationMethod: 'manual',
        locationError: 'Location access denied. Choose municipality manually.',
      }),
    )
    const { onSubmit, user } = renderFast()

    await user.selectOptions(screen.getByLabelText('Municipality'), 'daet')
    await user.type(screen.getByLabelText(/mobile number/i), '09171234567')
    await user.click(screen.getByRole('checkbox', { name: /consent to sharing/i }))
    await user.click(screen.getByRole('button', { name: /send to mdrrmo/i }))

    const [, step2] = onSubmit.mock.calls[0] as [unknown, Record<string, unknown>]
    expect(step2).toMatchObject({ municipalityId: 'daet', locationMethod: 'manual' })
  })

  it('sends once on a double tap, and again after a save error', async () => {
    sessionStorage.setItem('bantayog.reporter.msisdn', '09171234567')
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    const view = render(<FastReport preset="trapped" onSubmit={onSubmit} onBack={vi.fn()} />)

    await user.click(screen.getByRole('checkbox', { name: /consent to sharing/i }))
    await user.dblClick(screen.getByRole('button', { name: /send to mdrrmo/i }))
    expect(onSubmit).toHaveBeenCalledTimes(1)

    view.rerender(
      <FastReport preset="trapped" onSubmit={onSubmit} onBack={vi.fn()} error="Storage full" />,
    )
    await user.click(screen.getByRole('button', { name: /send to mdrrmo/i }))
    expect(onSubmit).toHaveBeenCalledTimes(2)
  })

  it('does not send the old municipality while a switch to GPS is still finding the fix', async () => {
    sessionStorage.setItem('bantayog.reporter.msisdn', '09171234567')
    gpsMock.mockReturnValue(gpsState({ location: null, locationMethod: 'manual' }))
    const { onSubmit, user } = renderFast()
    await user.selectOptions(screen.getByLabelText('Municipality'), 'daet')

    // "Use my current location instead": the fix has not arrived yet.
    gpsMock.mockReturnValue(gpsState({ location: null, locationMethod: 'manual', isLoading: true }))
    await user.click(screen.getByRole('checkbox', { name: /consent to sharing/i }))
    await user.click(screen.getByRole('button', { name: /send to mdrrmo/i }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/location/i)
  })

  it('keeps the screen, and its answers, until a send in progress settles', () => {
    renderFast({ isSubmitting: true })
    expect(screen.getByRole('button', { name: 'Go back' })).toBeDisabled()
  })

  it('offers typhoon as a cause', () => {
    renderFast()
    expect(screen.getByRole('button', { name: 'Typhoon' })).toBeInTheDocument()
  })

  it('shows a save error from the wizard', () => {
    renderFast({ error: 'Storage full' })
    expect(screen.getByRole('alert')).toHaveTextContent('Storage full')
  })
})
