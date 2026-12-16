import { afterEach, describe, it, expect, vi } from 'vitest'
import { setLanguage } from '../../hooks/useLanguage.js'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { Step1Evidence } from './Step1Evidence.js'

function makeFile(name: string, type: string, sizeBytes: number): File {
  // Allocate a typed array but lie about its size via a getter — happy-dom honors
  // the actual byte length, so we set sizeBytes via Object.defineProperty.
  const file = new File([new Uint8Array(0)], name, { type })
  Object.defineProperty(file, 'size', { value: sizeBytes })
  return file
}

function renderStep1() {
  const onNext = vi.fn()
  const onBack = vi.fn()
  const utils = render(<Step1Evidence onNext={onNext} onBack={onBack} />)
  return { onNext, onBack, ...utils }
}

describe('Step1Evidence — photo validation', () => {
  it('rejects non-image MIME types', () => {
    renderStep1()
    const input = screen.getByLabelText<HTMLInputElement>(/upload photo/i)
    const badFile = makeFile('virus.exe', 'application/x-msdownload', 1000)

    fireEvent.change(input, { target: { files: [badFile] } })

    expect(screen.getByRole('alert')).toHaveTextContent(/JPG, PNG, or WebP/i)
    expect(input.value).toBe('')
  })

  it('rejects images larger than 20 MB', () => {
    renderStep1()
    const input = screen.getByLabelText<HTMLInputElement>(/upload photo/i)
    const tooBig = makeFile('huge.jpg', 'image/jpeg', 21 * 1024 * 1024)

    fireEvent.change(input, { target: { files: [tooBig] } })

    expect(screen.getByRole('alert')).toHaveTextContent(/Maximum size is 20 MB/i)
    expect(input.value).toBe('')
  })

  it('accepts a valid JPG within size limit', () => {
    renderStep1()
    const input = screen.getByLabelText<HTMLInputElement>(/upload photo/i)
    const goodFile = makeFile('photo.jpg', 'image/jpeg', 200_000)

    fireEvent.change(input, { target: { files: [goodFile] } })

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText('Remove photo')).toBeInTheDocument()
  })
})

describe('Step1Evidence — incident type validation', () => {
  it('disables Continue button when no type selected on mount', () => {
    renderStep1()
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
  })

  it('Skip photo button shows error when no type selected', () => {
    renderStep1()
    fireEvent.click(screen.getByRole('button', { name: /skip photo/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(/select an incident type/i)
  })

  it('Skip photo advances when type is explicitly selected', () => {
    const { onNext } = renderStep1()
    fireEvent.click(screen.getByRole('button', { name: /^flood$/i }))
    fireEvent.change(screen.getByLabelText(/short description/i), {
      target: { value: 'Flood water is entering homes.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /skip photo/i }))
    expect(onNext).toHaveBeenCalledWith(
      expect.objectContaining({
        reportType: 'flood',
        photoFile: null,
        description: 'Flood water is entering homes.',
        peopleInjured: false,
        peopleTrapped: false,
      }),
    )
  })

  it('announces the chosen hazard and keeps its label readable', () => {
    renderStep1()
    const flood = screen.getByRole('button', { name: /^flood$/i })
    expect(flood).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(flood)

    expect(flood).toHaveAttribute('aria-pressed', 'true')
    // Hazard hues (warning-500 is 3.2:1 on white) fail AA as text; the
    // border, tint and icon carry the colour, the label stays dark.
    expect(within(flood).getByText('Flood')).toHaveClass('text-surface-900')
  })

  it('requires a short description before continuing', () => {
    renderStep1()
    fireEvent.click(screen.getByRole('button', { name: /^flood$/i }))
    fireEvent.click(screen.getByRole('button', { name: /skip photo/i }))
    expect(screen.getByRole('alert')).toHaveTextContent(/describe what happened/i)
  })

  it('captures injury and trapped indicators', () => {
    const { onNext } = renderStep1()
    fireEvent.click(screen.getByRole('button', { name: /^flood$/i }))
    fireEvent.change(screen.getByLabelText(/short description/i), {
      target: { value: 'Flood water is entering homes.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /people injured yes/i }))
    fireEvent.click(screen.getByRole('button', { name: /people trapped yes/i }))
    fireEvent.change(screen.getByLabelText(/why is this urgent/i), {
      target: { value: 'A family is stuck on the second floor.' },
    })

    fireEvent.click(screen.getByRole('button', { name: /skip photo/i }))

    expect(onNext).toHaveBeenCalledWith(
      expect.objectContaining({
        peopleInjured: true,
        peopleTrapped: true,
        urgencyReason: 'A family is stuck on the second floor.',
      }),
    )
  })

  it('asks who needs help only once someone is trapped or injured', () => {
    renderStep1()
    expect(screen.queryByLabelText(/how many people need help/i)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /people trapped yes/i }))
    expect(screen.getByLabelText(/how many people need help/i)).toBeInTheDocument()
  })

  it('captures headcount, vulnerable people, position and whether the reporter is with them', () => {
    const { onNext } = renderStep1()
    fireEvent.click(screen.getByRole('button', { name: /^flood$/i }))
    fireEvent.change(screen.getByLabelText(/short description/i), {
      target: { value: 'Water at roof level.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /people trapped yes/i }))
    fireEvent.click(screen.getByRole('button', { name: /more people/i }))
    fireEvent.click(screen.getByRole('button', { name: /more people/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Older adult' }))
    fireEvent.click(screen.getByRole('button', { name: 'Child or infant' }))
    fireEvent.click(screen.getByRole('button', { name: 'On the roof' }))
    fireEvent.click(screen.getByRole('button', { name: /reporting for someone else/i }))
    expect(screen.getByText(/set the location where they are/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /skip photo/i }))

    expect(onNext).toHaveBeenCalledWith(
      expect.objectContaining({
        peopleTrapped: true,
        rescue: {
          peopleNeedingHelp: 2,
          vulnerableGroups: ['older_adult', 'child'],
          peoplePosition: 'roof',
          reporterOnScene: false,
        },
      }),
    )
  })

  it('drops the rescue answers if nobody turns out to be trapped or injured', () => {
    const { onNext } = renderStep1()
    fireEvent.click(screen.getByRole('button', { name: /^flood$/i }))
    fireEvent.change(screen.getByLabelText(/short description/i), {
      target: { value: 'Street is flooded.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /people trapped yes/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Older adult' }))
    fireEvent.click(screen.getByRole('button', { name: /people trapped no/i }))

    fireEvent.click(screen.getByRole('button', { name: /skip photo/i }))

    expect(onNext).toHaveBeenCalledWith(expect.not.objectContaining({ rescue: expect.anything() }))
  })

  it('reveals less common incident types on demand', () => {
    renderStep1()
    expect(screen.queryByRole('button', { name: /^landslide$/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /more incident types/i }))
    expect(screen.getByRole('button', { name: /^landslide$/i })).toBeInTheDocument()
  })
})

describe('Step1Evidence — fast report entry', () => {
  it('opens the fast report with the answer tapped, before any other question', () => {
    const onStartFastReport = vi.fn()
    render(
      <Step1Evidence onNext={vi.fn()} onBack={vi.fn()} onStartFastReport={onStartFastReport} />,
    )

    const card = screen.getByRole('region', { name: /trapped or hurt right now/i })
    const typeQuestion = screen.getByText(/what type of incident/i)
    expect(
      card.compareDocumentPosition(typeQuestion) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Someone is hurt' }))
    expect(onStartFastReport).toHaveBeenCalledWith('injured')
  })

  it('hides the entry card when no fast report is wired', () => {
    renderStep1()
    expect(screen.queryByRole('region', { name: /trapped or hurt right now/i })).toBeNull()
  })
})

describe('Step1Evidence in Filipino', () => {
  afterEach(() => {
    setLanguage('en')
  })

  it('asks every question in Filipino, errors included', () => {
    setLanguage('fil')
    renderStep1()

    expect(
      screen.getByRole('heading', { level: 1, name: 'Mag-ulat ng Insidente' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Hakbang 1 sa 3')).toBeInTheDocument()
    expect(screen.getByText('Anong uri ng insidente ito?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Baha' })).toBeInTheDocument()
    expect(screen.getByLabelText('Maikling paglalarawan')).toBeInTheDocument()
    expect(screen.getByText('May nasaktan ba?')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Laktawan muna ang larawan' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Pumili ng uri ng insidente para magpatuloy.',
    )
  })
})
