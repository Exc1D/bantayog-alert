import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import type { WizardSnapshot } from '../../services/wizard-snapshot.js'

const { saved } = vi.hoisted(() => ({ saved: { snapshot: null as WizardSnapshot | null } }))

vi.mock('../../services/wizard-snapshot.js', () => ({
  wizardSnapshot: {
    load: () => Promise.resolve(saved.snapshot),
    save: (snapshot: WizardSnapshot) => {
      saved.snapshot = snapshot
      return Promise.resolve()
    },
    clear: () => {
      saved.snapshot = null
      return Promise.resolve()
    },
  },
}))
vi.mock('../../hooks/useOfficialEmergency.js', () => ({ useOfficialEmergency: () => false }))

import { SubmitReportForm } from './index.js'

/** The Back button of the phone itself. */
function PhoneBack() {
  const navigate = useNavigate()
  return <button onClick={() => void navigate(-1)}>phone back</button>
}

function openReport(link = '/report') {
  return render(
    <MemoryRouter initialEntries={['/', link]} initialIndex={1}>
      <PhoneBack />
      <Routes>
        <Route path="/" element={<h1>Home</h1>} />
        <Route path="/report" element={<SubmitReportForm />} />
      </Routes>
    </MemoryRouter>,
  )
}

const tap = async (name: string) => {
  fireEvent.click(await screen.findByRole('button', { name }))
}
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })

async function answerWhat() {
  await tap('Flood')
  await tap('No one')
  await tap('Knee-deep water')
  await tap('Continue')
}

beforeEach(() => {
  saved.snapshot = null
  sessionStorage.clear()
  localStorage.setItem('bantayog_location_auto', 'false')
})

describe('SubmitReportForm', () => {
  it('goes back one question at a time with the phone, then Home', async () => {
    openReport()
    await answerWhat()
    await heading('Where is it?')
    await tap('phone back')
    expect(await screen.findByRole('button', { name: 'Knee-deep water' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await tap('phone back')
    expect(await heading('Home')).toBeInTheDocument()
  })

  it('keeps an unfinished second step through a reload', async () => {
    const { unmount } = openReport()
    await answerWhat()
    await tap('Somewhere else')
    fireEvent.change(screen.getByLabelText('Town'), { target: { value: 'labo' } })
    // A reload stops the page before React can tidy up.
    const kept = Object.keys(sessionStorage).map(
      (key) => [key, sessionStorage.getItem(key) ?? ''] as const,
    )
    unmount()
    for (const [key, value] of kept) sessionStorage.setItem(key, value)

    openReport()
    await heading('Where is it?')
    expect(screen.getByLabelText('Town')).toHaveValue('labo')
    await tap('phone back')
    expect(await screen.findByRole('button', { name: 'Knee-deep water' })).toBeInTheDocument()
  })

  async function reachCheck() {
    openReport()
    await answerWhat()
    await tap('Somewhere else')
    fireEvent.change(screen.getByLabelText('Town'), { target: { value: 'labo' } })
    fireEvent.change(screen.getByLabelText('Your mobile number'), {
      target: { value: '09171234567' },
    })
    await tap('Continue')
    await heading('All correct? Send it.')
  }

  it('returns straight to the check page after one answer is changed', async () => {
    await reachCheck()
    await tap('Change: Flood')
    await tap('Water is rising fast')
    await tap('Continue')
    await heading('All correct? Send it.')
    expect(screen.getByRole('list', { name: 'Your report' })).toHaveTextContent(
      'Water is rising fast',
    )
    await tap('phone back')
    expect(await heading('Where is it?')).toBeInTheDocument()
  })

  it('keeps the old answer when a change is left with the phone', async () => {
    await reachCheck()
    await tap('Change: Flood')
    await tap('Knee-deep water')
    await tap('phone back')
    await heading('All correct? Send it.')
    expect(screen.getByRole('list', { name: 'Your report' })).toHaveTextContent('Knee-deep water')
  })

  it('starts the next report empty once this one is left', async () => {
    const { unmount } = openReport('/report?need=trapped')
    fireEvent.change(await screen.findByLabelText('How many people need help?'), {
      target: { value: '4' },
    })
    unmount()
    openReport('/report?need=trapped')
    expect(await screen.findByLabelText('How many people need help?')).toHaveValue(null)
  })

  it('leaves a fast report opened from Home straight back to Home', async () => {
    openReport('/report?need=trapped')
    await tap('Go back')
    expect(await heading('Home')).toBeInTheDocument()
  })

  it('leaves a fast report opened from the form back to the form', async () => {
    openReport()
    await tap('Someone is trapped')
    await heading('Who needs help?')
    await tap('phone back')
    expect(await screen.findByRole('button', { name: 'Flood' })).toBeInTheDocument()
  })
})
