import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { setLanguage } from '../../hooks/useLanguage.js'
import { CheckStep } from './CheckStep.js'
import type { Step1Data, Step2Data } from './useReportWizard.js'

const what: Step1Data = {
  reportType: 'flood',
  description: 'Knee-deep water.',
  peopleInjured: false,
  peopleTrapped: false,
  photoFile: null,
}
const where: Step2Data = {
  location: { lat: 14.114, lng: 122.957 },
  locationMethod: 'gps',
  locationConfidence: 'approximate',
  nearestLandmark: 'chapel',
  reporterMsisdn: '+639171234567',
}

function renderStep(props: { what?: Step1Data; where?: Step2Data; hasError?: boolean } = {}) {
  const onEdit = vi.fn()
  const onSubmit = vi.fn()
  render(
    <MemoryRouter>
      <CheckStep
        what={what}
        where={where}
        isSubmitting={false}
        hasError={false}
        onBack={vi.fn()}
        {...props}
        onEdit={onEdit}
        onSubmit={onSubmit}
      />
    </MemoryRouter>,
  )
  return { onEdit, onSubmit }
}

const send = () => screen.getByRole('button', { name: 'Send to MDRRMO' })

afterEach(() => {
  setLanguage('en')
})

describe('CheckStep', () => {
  it('reads the report back in plain words, without coordinates', () => {
    renderStep()
    const list = screen.getByRole('list', { name: 'Your report' })
    expect(list).toHaveTextContent('Knee-deep water.')
    expect(list).toHaveTextContent('No one is hurt or trapped')
    expect(list).toHaveTextContent('Close to you, near Daet')
    expect(list).toHaveTextContent('chapel')
    expect(list).toHaveTextContent('+639171234567')
    expect(list).not.toHaveTextContent('14.1')
  })

  it('shows the rescue details, and a town typed by hand', () => {
    renderStep({
      what: {
        ...what,
        peopleTrapped: true,
        rescue: { peopleNeedingHelp: 3, vulnerableGroups: ['child'], peoplePosition: 'roof' },
      },
      where: {
        ...where,
        locationMethod: 'manual',
        locationConfidence: 'manual',
        municipalityLabel: 'Labo',
        barangayId: 'Fundado',
      },
    })
    expect(screen.getByText('Someone is trapped')).toBeInTheDocument()
    expect(screen.getByText('3 people, Child or infant, On the roof')).toBeInTheDocument()
    expect(screen.getByText('Fundado, Labo')).toBeInTheDocument()
  })

  it('says what was left out, so nothing is missed by accident', () => {
    const { nearestLandmark: _landmark, ...withoutLandmark } = where
    renderStep({ where: withoutLandmark })
    expect(screen.getByText('No photo')).toBeInTheDocument()
    expect(screen.getByText('No landmark')).toBeInTheDocument()
  })

  it('goes back to the step that holds the answer', () => {
    const { onEdit } = renderStep()
    fireEvent.click(screen.getByRole('button', { name: 'Change: Flood' }))
    expect(onEdit).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Change: Your mobile number' }))
    expect(onEdit).toHaveBeenLastCalledWith(2)
  })

  it('sends only after the person agrees', () => {
    const { onSubmit } = renderStep()
    expect(send()).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('Tick the box above, then send.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /I consent to sharing/ }))
    fireEvent.click(send())
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it('says the report was not sent when it could not be saved', () => {
    renderStep({ hasError: true })
    expect(screen.getByRole('alert')).toHaveTextContent('it was not sent. Try again, or call 911.')
  })

  it('reads in Filipino', () => {
    setLanguage('fil')
    renderStep()
    expect(screen.getByText('Walang nasaktan o na-trap')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ipadala sa MDRRMO' })).toBeInTheDocument()
  })
})
