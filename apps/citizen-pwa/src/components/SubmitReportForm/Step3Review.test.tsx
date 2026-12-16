import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../../hooks/useLanguage.js'
import { render, screen } from '@testing-library/react'

import { Step3Review } from './Step3Review.js'

const reportData = {
  reportType: 'flood',
  description: '',
  peopleInjured: false,
  peopleTrapped: false,
  locationConfidence: 'manual' as const,
  location: { lat: 14.1, lng: 122.9 },
  reporterName: 'Juan',
  reporterMsisdn: '+639171234567',
  locationMethod: 'manual' as const,
  photoAttached: false,
  municipalityLabel: 'Daet',
  barangayId: 'Barangay 1',
}

describe('Step3Review', () => {
  it('shows a factual report readiness card before the summary', () => {
    render(<Step3Review onBack={vi.fn()} onSubmit={vi.fn()} reportData={reportData} />)

    const readiness = screen.getByRole('region', { name: /report readiness/i })
    expect(readiness).toHaveTextContent(
      'Your incident type and location are included. Adding a short description may help responders verify faster.',
    )
    expect(readiness).toHaveTextContent('Add a photo only if it is safe to do so.')
  })

  it('lets the citizen check the rescue details before sending', () => {
    render(
      <Step3Review
        onBack={vi.fn()}
        onSubmit={vi.fn()}
        reportData={{
          ...reportData,
          peopleTrapped: true,
          rescue: {
            peopleNeedingHelp: 3,
            vulnerableGroups: ['older_adult'],
            peoplePosition: 'roof',
            reporterOnScene: false,
          },
        }}
      />,
    )

    expect(screen.getByText('3 people, Older adult, On the roof')).toBeInTheDocument()
    expect(screen.getByText(/you are not with them/i)).toBeInTheDocument()
  })
})

describe('Step3Review in Filipino', () => {
  afterEach(() => {
    setLanguage('en')
  })

  it('reviews the report and asks for confirmation in Filipino', () => {
    setLanguage('fil')
    render(<Step3Review onBack={vi.fn()} onSubmit={vi.fn()} reportData={reportData} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Suriin ang Ulat' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Kahandaan ng ulat' })).toBeInTheDocument()
    expect(screen.getByText('Buod ng Ulat')).toBeInTheDocument()
    expect(screen.getByText('Baha')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ipadala ang Ulat' })).toBeDisabled()
  })
})
