import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { setLanguage } from '../../hooks/useLanguage.js'
import { EMPTY_STEP1_DATA, type Step1Data } from './useReportWizard.js'
import { WhatStep } from './WhatStep.js'

function renderStep(initial: Partial<Step1Data> = {}) {
  const onNext = vi.fn<(data: Step1Data) => void>()
  const onChange = vi.fn<(data: Step1Data) => void>()
  const onStartFastReport = vi.fn()
  const view = render(
    <MemoryRouter>
      <WhatStep
        initial={{ ...EMPTY_STEP1_DATA, ...initial }}
        onChange={onChange}
        onNext={onNext}
        onBack={vi.fn()}
        onStartFastReport={onStartFastReport}
      />
    </MemoryRouter>,
  )
  return { ...view, onNext, onChange, onStartFastReport }
}

const tap = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }))
}
const goOn = () => screen.getByRole('button', { name: 'Continue' })

afterEach(() => {
  setLanguage('en')
  vi.unstubAllGlobals()
})

describe('WhatStep', () => {
  it('offers the fast report before anything else is asked', () => {
    const { onStartFastReport } = renderStep()
    tap('Someone is trapped')
    expect(onStartFastReport).toHaveBeenCalledWith('trapped')
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument()
  })

  it('keeps 911 one tap away', () => {
    renderStep()
    expect(screen.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
  })

  it('makes a full report from taps alone', () => {
    const { onNext } = renderStep()
    tap('Flood')
    expect(goOn()).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('Is anyone hurt? Tap one.')).toBeInTheDocument()
    tap('No one')
    expect(goOn()).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByText('Tap or write what you see.')).toBeInTheDocument()
    tap('Knee-deep water')
    tap('Water is rising fast')
    fireEvent.click(goOn())
    expect(onNext).toHaveBeenCalledWith({
      reportType: 'flood',
      description: 'Knee-deep water. Water is rising fast.',
      peopleInjured: false,
      peopleTrapped: false,
      hasAnsweredPeople: true,
      photoFile: null,
    })
  })

  it('never answers "is anyone hurt?" for the person', () => {
    renderStep({ reportType: 'fire', description: 'Smoke' })
    for (const name of ['No one', 'Someone is hurt', 'Someone is trapped']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'false')
    }
    tap('Someone is hurt')
    tap('Someone is hurt')
    expect(goOn()).toHaveAttribute('aria-disabled', 'true')
  })

  it('asks rescue details only when someone needs help, all of them optional', () => {
    const { onNext } = renderStep({ reportType: 'flood', description: 'High water' })
    expect(screen.queryByText('How many people need help?')).not.toBeInTheDocument()
    tap('Someone is trapped')
    tap('More people')
    tap('Older adult')
    tap('On the roof')
    fireEvent.click(goOn())
    expect(onNext.mock.lastCall?.[0]).toMatchObject({
      peopleTrapped: true,
      rescue: {
        peopleNeedingHelp: 1,
        vulnerableGroups: ['older_adult'],
        peoplePosition: 'roof',
      },
    })
  })

  it('drops the tapped words when the hazard changes, but keeps typed ones', () => {
    const { onChange } = renderStep({ reportType: 'flood', description: 'Near the bridge' })
    tap('Knee-deep water')
    expect(onChange.mock.lastCall?.[0].description).toBe('Knee-deep water. Near the bridge')
    tap('Change')
    tap('Fire')
    expect(onChange.mock.lastCall?.[0]).toMatchObject({
      reportType: 'fire',
      description: 'Near the bridge',
    })
    expect(screen.getByRole('button', { name: 'Thick smoke' })).toBeInTheDocument()
  })

  it('refuses a file that is not a photo, and one that is too big', () => {
    renderStep({ reportType: 'flood' })
    const input = screen.getByLabelText('Upload photo')
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] },
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a JPG, PNG or WebP photo.')
    const big = new File(['x'], 'big.jpg', { type: 'image/jpeg' })
    Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 })
    fireEvent.change(input, { target: { files: [big] } })
    expect(screen.getByRole('alert')).toHaveTextContent('That photo is 21.0 MB.')
  })

  it('draws the chosen photo, and lets it be taken off', () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 320, height: 180, close: vi.fn() }),
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D)
    const { onChange } = renderStep({ reportType: 'flood' })
    const photo = new File(['x'], 'flood.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Upload photo'), { target: { files: [photo] } })
    expect(screen.getByRole('img', { name: 'Photo preview' })).toBeInTheDocument()
    expect(onChange.mock.lastCall?.[0].photoFile).toBe(photo)
    tap('Remove photo')
    expect(onChange.mock.lastCall?.[0].photoFile).toBeNull()
  })

  it('asks and answers in Filipino', () => {
    setLanguage('fil')
    const { onNext } = renderStep()
    tap('Baha')
    tap('Wala')
    tap('Hanggang tuhod ang tubig')
    tap('Magpatuloy')
    expect(onNext.mock.lastCall?.[0].description).toBe('Hanggang tuhod ang tubig.')
  })
})
