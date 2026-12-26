import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useReportWizard, type UseReportWizardOptions } from './useReportWizard.js'
import type { WizardSnapshot } from '../../services/wizard-snapshot.js'

const snapshotLoadMock = vi.hoisted(() => vi.fn())
const snapshotSaveMock = vi.hoisted(() => vi.fn())
const snapshotClearMock = vi.hoisted(() => vi.fn())
const createDraftMock = vi.hoisted(() => vi.fn())

vi.mock('../../services/wizard-snapshot', () => ({
  wizardSnapshot: {
    load: snapshotLoadMock,
    save: snapshotSaveMock,
    clear: snapshotClearMock,
  },
}))

vi.mock('../../services/submit-report', () => ({
  createDraft: createDraftMock,
}))

vi.mock('@bantayog/shared-ui/image-compress', () => ({
  compressImage: vi.fn(),
}))

vi.mock('../../services/localForageReports', () => ({
  saveReport: vi.fn().mockResolvedValue(undefined),
}))

const step1 = {
  reportType: 'flood',
  description: 'Water is rising near the bridge',
  peopleInjured: true,
  peopleTrapped: false,
  urgencyReason: 'child trapped nearby',
  rescue: { peopleNeedingHelp: 2, vulnerableGroups: ['child' as const], reporterOnScene: true },
  photoFile: null,
}

const step2 = {
  location: { lat: 14.1122, lng: 122.9553 },
  reporterMsisdn: '+639171234567',
  locationMethod: 'manual' as const,
  locationConfidence: 'manual' as const,
  municipalityId: 'daet',
  municipalityLabel: 'Daet',
  barangayId: 'Barangay 1',
  nearestLandmark: 'Town plaza',
}

function makeSnapshot({
  step,
  step1,
  step2: persistedStep2,
}: {
  step: WizardSnapshot['step']
  step1: WizardSnapshot['step1']
  step2: WizardSnapshot['step2']
}): WizardSnapshot {
  return {
    step,
    step1,
    step2: persistedStep2,
    updatedAt: Date.now(),
  }
}

function renderText(value: string | undefined): string {
  return value ?? ''
}

function renderLocation(step2: WizardSnapshot['step2']): string {
  if (!step2) return ''
  return `${String(step2.location.lat)},${String(step2.location.lng)}`
}

function SavedWords({ step1: saved }: { step1: { description: string } | null }) {
  return <p data-testid="description">{renderText(saved?.description)}</p>
}

function WizardHarness(options: Partial<UseReportWizardOptions>) {
  const wizard = useReportWizard({ onNavigateHome: vi.fn(), ...options })

  return (
    <div>
      <p data-testid="loaded">{String(wizard.hasLoadedSnapshot)}</p>
      <p data-testid="step">{wizard.step}</p>
      <p data-testid="has-step1">{String(Boolean(wizard.formData.step1))}</p>
      <p data-testid="has-step2">{String(Boolean(wizard.formData.step2))}</p>
      <p data-testid="report-type">{renderText(wizard.formData.step1?.reportType)}</p>
      <SavedWords step1={wizard.formData.step1} />
      <p data-testid="step2-phone">{renderText(wizard.formData.step2?.reporterMsisdn)}</p>
      <p data-testid="step2-location">{renderLocation(wizard.formData.step2)}</p>
      <p data-testid="step2-confidence">{renderText(wizard.formData.step2?.locationConfidence)}</p>
      <p data-testid="municipality">{renderText(wizard.formData.step2?.municipalityLabel)}</p>
      <p data-testid="draft-ref">{renderText(wizard.draft?.publicRef)}</p>
      <p data-testid="fast-preset">{wizard.fastReportPreset ?? 'none'}</p>
      <p data-testid="draft-error">{String(wizard.hasDraftError)}</p>
      <button
        type="button"
        onClick={() => {
          wizard.startFastReport('trapped')
        }}
      >
        start fast
      </button>
      <button type="button" onClick={wizard.handleFastBack}>
        fast back
      </button>
      <button type="button" onClick={() => void wizard.handleFastSubmit(step1, step2)}>
        fast submit
      </button>
      <button
        type="button"
        onClick={() => {
          wizard.handleStep1Next(step1)
        }}
      >
        step 1 next
      </button>
      <button
        type="button"
        onClick={() => {
          wizard.handleStep2Next(step2)
        }}
      >
        step 2 next
      </button>
      <button
        type="button"
        onClick={() => {
          wizard.goToStep(1)
        }}
      >
        step 2 back
      </button>
      <button
        type="button"
        onClick={() => {
          wizard.goToStep(2)
        }}
      >
        step 3 back
      </button>
      <button type="button" onClick={() => void wizard.handleStep3Submit()}>
        submit
      </button>
      <button type="button" onClick={wizard.handleStep1Back}>
        leave
      </button>
      <button
        type="button"
        onClick={() => {
          wizard.handleStep1Change({ ...step1, description: '' })
        }}
      >
        only tap a type
      </button>
      <button
        type="button"
        onClick={() => {
          wizard.handleStep1Change(step1)
        }}
      >
        write words
      </button>
      <p data-testid="answered-people">{String(wizard.formData.step1?.hasAnsweredPeople)}</p>
    </div>
  )
}

type TestUser = ReturnType<typeof userEvent.setup>

async function renderLoadedWizard(): Promise<TestUser> {
  const user = userEvent.setup()
  render(<WizardHarness />, { wrapper: MemoryRouter })

  await waitFor(() => {
    expect(screen.getByTestId('loaded')).toHaveTextContent('true')
  })

  return user
}

async function advanceToReview(user: TestUser): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'step 1 next' }))
  await user.click(screen.getByRole('button', { name: 'step 2 next' }))
}

interface HydrationExpectation {
  step: string
  hasStep1: string
  hasStep2: string
  reportType?: string
  step2Phone?: string
  step2Location?: string
  step2Confidence?: string
  municipality?: string
}

async function expectHydratedWizard(
  snapshot: WizardSnapshot,
  expected: HydrationExpectation,
): Promise<void> {
  snapshotLoadMock.mockResolvedValue(snapshot)

  await renderLoadedWizard()

  expect(screen.getByTestId('step')).toHaveTextContent(expected.step)
  expect(screen.getByTestId('has-step1')).toHaveTextContent(expected.hasStep1)
  expect(screen.getByTestId('has-step2')).toHaveTextContent(expected.hasStep2)
  if (expected.reportType !== undefined) {
    expect(screen.getByTestId('report-type')).toHaveTextContent(expected.reportType)
  }
  if (expected.step2Phone !== undefined) {
    expect(screen.getByTestId('step2-phone')).toHaveTextContent(expected.step2Phone)
  }
  if (expected.step2Location !== undefined) {
    expect(screen.getByTestId('step2-location')).toHaveTextContent(expected.step2Location)
  }
  if (expected.step2Confidence !== undefined) {
    expect(screen.getByTestId('step2-confidence')).toHaveTextContent(expected.step2Confidence)
  }
  if (expected.municipality !== undefined) {
    expect(screen.getByTestId('municipality')).toHaveTextContent(expected.municipality)
  }
}

describe('useReportWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    snapshotLoadMock.mockResolvedValue(null)
    snapshotSaveMock.mockResolvedValue(undefined)
    snapshotClearMock.mockResolvedValue(undefined)
    createDraftMock.mockResolvedValue({
      draft: {
        id: 'draft-1',
        publicRef: 'BA-123',
        reportType: 'flood',
        severity: 'high',
        location: step2.location,
        updatedAt: Date.now(),
      },
      secret: 'secret-1',
    })
  })

  it('advances and retreats steps while preserving entered data', async () => {
    const user = await renderLoadedWizard()

    await user.click(screen.getByRole('button', { name: 'step 1 next' }))
    expect(screen.getByTestId('step')).toHaveTextContent('2')
    expect(screen.getByTestId('report-type')).toHaveTextContent('flood')

    await user.click(screen.getByRole('button', { name: 'step 2 next' }))
    expect(screen.getByTestId('step')).toHaveTextContent('3')
    expect(screen.getByTestId('municipality')).toHaveTextContent('Daet')

    await user.click(screen.getByRole('button', { name: 'step 3 back' }))
    expect(screen.getByTestId('step')).toHaveTextContent('2')
    await user.click(screen.getByRole('button', { name: 'step 2 back' }))
    expect(screen.getByTestId('step')).toHaveTextContent('1')
    expect(screen.getByTestId('report-type')).toHaveTextContent('flood')
    expect(screen.getByTestId('municipality')).toHaveTextContent('Daet')
  })

  it('does not autosave before the snapshot load finishes', async () => {
    let resolveLoad: ((value: null) => void) | undefined
    snapshotLoadMock.mockReturnValue(
      new Promise<null>((resolve) => {
        resolveLoad = resolve
      }),
    )

    render(<WizardHarness />, { wrapper: MemoryRouter })

    expect(snapshotSaveMock).not.toHaveBeenCalled()

    act(() => {
      resolveLoad?.(null)
    })

    await waitFor(() => {
      expect(snapshotSaveMock).toHaveBeenCalledWith({ step: 1, step1: null, step2: null })
    })
  })

  it('restores a valid step 3 snapshot with sanitized step2 values', async () => {
    await expectHydratedWizard(
      makeSnapshot({
        step: 3,
        step1: {
          reportType: ' flood ',
          description: '  Water is rising near the bridge  ',
          peopleInjured: true,
          peopleTrapped: false,
          urgencyReason: '  child trapped nearby  ',
        },
        step2: {
          location: { lat: 14.1122, lng: 122.9553 },
          reporterMsisdn: '+639171234567 ',
          locationMethod: 'gps',
          locationConfidence: 'exact',
          municipalityId: ' daet ',
          municipalityLabel: ' Daet ',
          barangayId: ' Barangay 1 ',
          nearestLandmark: ' Town plaza ',
        },
      }),
      {
        step: '3',
        hasStep1: 'true',
        hasStep2: 'true',
        reportType: 'flood',
        step2Phone: '+639171234567',
        step2Location: '14.1122,122.9553',
        step2Confidence: 'exact',
        municipality: 'Daet',
      },
    )
  })

  it('clamps a step 3 snapshot to step 1 when step1 data is missing', async () => {
    await expectHydratedWizard(
      makeSnapshot({
        step: 3,
        step1: null,
        step2,
      }),
      {
        step: '1',
        hasStep1: 'false',
        hasStep2: 'false',
      },
    )
  })

  it('clamps a step 3 snapshot to step 2 when step2 location is invalid', async () => {
    await expectHydratedWizard(
      makeSnapshot({
        step: 3,
        step1,
        step2: {
          ...step2,
          location: { lat: 999, lng: 122.9553 },
        },
      }),
      {
        step: '2',
        hasStep1: 'true',
        hasStep2: 'false',
      },
    )
  })

  it('sanitizes malformed step2 primitive values without dropping a valid snapshot', async () => {
    await expectHydratedWizard(
      makeSnapshot({
        step: 3,
        step1,
        step2: {
          ...step2,
          locationMethod: 'unknown',
          locationConfidence: 'unknown',
          municipalityId: 123,
          barangayId: 42,
        } as unknown as WizardSnapshot['step2'],
      }),
      {
        step: '3',
        hasStep1: 'true',
        hasStep2: 'true',
        step2Confidence: 'manual',
        municipality: 'Daet',
      },
    )
  })

  it('submits the final wizard state as the draft payload', async () => {
    const user = await renderLoadedWizard()

    await advanceToReview(user)
    await user.click(screen.getByRole('button', { name: 'submit' }))

    await waitFor(() => {
      expect(createDraftMock).toHaveBeenCalledWith(
        expect.objectContaining({
          reportType: 'flood',
          barangay: 'Barangay 1',
          description: 'Water is rising near the bridge',
          severity: 'high',
          location: step2.location,
          municipalityId: 'daet',
          barangayId: 'Barangay 1',
          nearestLandmark: 'Town plaza',
          triage: {
            peopleInjured: true,
            peopleTrapped: false,
            locationConfidence: 'manual',
            urgencyReason: 'child trapped nearby',
            peopleNeedingHelp: 2,
            vulnerableGroups: ['child'],
            // "Somewhere else" on step 2: the reporter is not with them.
            reporterOnScene: false,
          },
        }),
      )
    })
    expect(snapshotClearMock).toHaveBeenCalled()
    expect(screen.getByTestId('draft-ref')).toHaveTextContent('BA-123')
  })

  it('arrives with the type tapped on Home already chosen', async () => {
    snapshotLoadMock.mockResolvedValue(null)
    render(<WizardHarness linkedType="fire" />, { wrapper: MemoryRouter })

    await waitFor(() => {
      expect(screen.getByTestId('report-type')).toHaveTextContent('fire')
    })
    expect(screen.getByTestId('step')).toHaveTextContent('1')
  })

  it('keeps the words of a saved draft when another type is tapped on Home', async () => {
    snapshotLoadMock.mockResolvedValue(makeSnapshot({ step: 3, step1, step2 }))
    render(<WizardHarness linkedType="fire" />, { wrapper: MemoryRouter })

    await waitFor(() => {
      expect(screen.getByTestId('report-type')).toHaveTextContent('fire')
    })
    expect(screen.getByTestId('step')).toHaveTextContent('1')
    expect(screen.getByTestId('description')).toHaveTextContent(step1.description)
    expect(screen.getByTestId('step2-phone')).toHaveTextContent('+639171234567')
  })

  it('ignores a link with an unknown type or need', async () => {
    snapshotLoadMock.mockResolvedValue(null)
    render(<WizardHarness linkedType="dragon" linkedNeed="snacks" />, { wrapper: MemoryRouter })

    await waitFor(() => {
      expect(screen.getByTestId('loaded')).toHaveTextContent('true')
    })
    expect(screen.getByTestId('has-step1')).toHaveTextContent('false')
    expect(screen.getByTestId('fast-preset')).toHaveTextContent('none')
  })

  it('goes straight to the fast report when Home was told someone is hurt', () => {
    snapshotLoadMock.mockResolvedValue(null)
    render(<WizardHarness linkedNeed="injured" />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('fast-preset')).toHaveTextContent('injured')
  })

  it('opens the fast report with the tapped answer and returns to step 1 on back', async () => {
    const user = await renderLoadedWizard()

    await user.click(screen.getByRole('button', { name: 'start fast' }))
    expect(screen.getByTestId('fast-preset')).toHaveTextContent('trapped')

    await user.click(screen.getByRole('button', { name: 'fast back' }))
    expect(screen.getByTestId('fast-preset')).toHaveTextContent('none')
    expect(screen.getByTestId('step')).toHaveTextContent('1')
  })

  it('sends a fast report through the same draft as a full report, skipping review', async () => {
    const user = await renderLoadedWizard()

    await user.click(screen.getByRole('button', { name: 'start fast' }))
    await user.click(screen.getByRole('button', { name: 'fast submit' }))

    await waitFor(() => {
      expect(createDraftMock).toHaveBeenCalledWith(
        expect.objectContaining({
          reportType: 'flood',
          severity: 'high',
          contact: { phone: '+639171234567', smsConsent: true },
          triage: expect.objectContaining({ peopleInjured: true, peopleNeedingHelp: 2 }),
        }),
      )
    })
    expect(screen.getByTestId('draft-ref')).toHaveTextContent('BA-123')
    expect(snapshotClearMock).toHaveBeenCalled()
  })

  it('keeps the fast report open with an error when the draft cannot be saved', async () => {
    createDraftMock.mockRejectedValueOnce(new Error('Storage full'))
    const user = await renderLoadedWizard()

    await user.click(screen.getByRole('button', { name: 'start fast' }))
    await user.click(screen.getByRole('button', { name: 'fast submit' }))

    await waitFor(() => {
      expect(screen.getByTestId('draft-error')).toHaveTextContent('true')
    })
    expect(screen.getByTestId('fast-preset')).toHaveTextContent('trapped')
  })

  it('sends once on a double tap, and can be sent again after a failed save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    createDraftMock.mockRejectedValueOnce(new Error('Storage full'))
    const user = await renderLoadedWizard()
    await advanceToReview(user)
    const submit = screen.getByRole('button', { name: 'submit' })

    act(() => {
      submit.click()
      submit.click()
    })
    await waitFor(() => {
      expect(screen.getByTestId('draft-error')).toHaveTextContent('true')
    })
    expect(createDraftMock).toHaveBeenCalledOnce()

    await user.click(submit)
    await waitFor(() => {
      expect(screen.getByTestId('draft-ref')).toHaveTextContent('BA-123')
    })
    expect(createDraftMock).toHaveBeenCalledTimes(2)
  })

  it('keeps written words when the person leaves, but not a type that was only tapped', async () => {
    const user = await renderLoadedWizard()
    await user.click(screen.getByRole('button', { name: 'only tap a type' }))
    await user.click(screen.getByRole('button', { name: 'leave' }))
    expect(snapshotClearMock).toHaveBeenCalledOnce()

    await user.click(screen.getByRole('button', { name: 'write words' }))
    await user.click(screen.getByRole('button', { name: 'leave' }))
    expect(snapshotClearMock).toHaveBeenCalledOnce()
    expect(snapshotSaveMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        step1: expect.objectContaining({ description: step1.description }),
      }),
    )
  })

  it.each([
    [1, 'false'],
    [2, 'true'],
  ] as const)(
    'asks "is anyone hurt?" again only if step %s was not finished',
    async (step, answered) => {
      snapshotLoadMock.mockResolvedValue(
        makeSnapshot({ step, step1: { ...step1, peopleInjured: false }, step2: null }),
      )
      await renderLoadedWizard()
      expect(screen.getByTestId('answered-people')).toHaveTextContent(answered)
    },
  )
})
