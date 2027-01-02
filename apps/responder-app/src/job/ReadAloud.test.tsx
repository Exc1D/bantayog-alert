import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { toJob } from '../data/job'
import { setLanguage } from '../lib/language'
import { ReadAloud } from './ReadAloud'

vi.mock('../hooks/useTownRecord', () => ({
  useTownRecord: () => null,
  useTownRecords: () => [],
}))

const JOB = toJob('j1', {
  ...{ status: 'en_route', lifeSafety: { trapped: true, injured: false, peopleNeedingHelp: 4 } },
  incident: {
    ...{ reportType: 'flood', municipalityLabel: 'Daet', barangayId: 'Bagasbas' },
    ...{ landmark: 'The old bridge', pin: 'exact' },
  },
})
const phone = { speaking: false, cancel: vi.fn(), speak: vi.fn(), addEventListener: vi.fn() }
function withVoice(lang: string) {
  vi.stubGlobal('speechSynthesis', {
    ...phone,
    ...{ removeEventListener: vi.fn(), getVoices: () => [{ lang }] },
  })
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      constructor(readonly text: string) {}
    },
  )
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  setLanguage('en')
})

it('says what it is, who is in danger and where, in that order', () => {
  withVoice('en-US')
  render(<ReadAloud job={JOB} />)
  fireEvent.click(screen.getByRole('button', { name: 'Read it to me' }))
  expect(phone.speak).toHaveBeenCalledWith(
    expect.objectContaining({
      text: 'Flood. People are trapped. 4 people. Bagasbas, Daet. Near: The old bridge',
    }),
  )
})

it('is not there when the phone cannot say it in their language', () => {
  setLanguage('fil')
  withVoice('en-US')
  render(<ReadAloud job={JOB} />)
  expect(screen.queryByRole('button')).toBeNull()
  cleanup()
  withVoice('fil_PH')
  render(<ReadAloud job={JOB} />)
  expect(screen.getByRole('button')).toBeInTheDocument()
})

it('is not there on a phone without any voice', () => {
  render(<ReadAloud job={JOB} />)
  expect(screen.queryByRole('button')).toBeNull()
})
