import { beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const call = vi.hoisted(() => vi.fn<(name: string, sent: unknown) => Promise<unknown>>())
vi.mock('firebase/functions', () => ({
  httpsCallable: (_: unknown, name: string) => (sent: unknown) =>
    call(name, sent).then((data) => ({ data })),
}))
vi.mock('../services/firebase.js', () => ({ fns: () => ({}), hasFirebaseConfig: () => true }))
vi.mock('../services/localForageReports.js', () => ({
  loadReports: () => Promise.resolve([{ publicRef: 'abcd1234', secret: 's3cret' }]),
}))

import type { MyReport } from './MapTab/types.js'
import { saveStory, toStory } from '../lib/story-store.js'
import { YourReportCard } from './HomeTab/YourReportCard.js'
import { ResponderNotice } from './ResponderNotice.js'

const report: MyReport = {
  ...{ publicRef: 'abcd1234', reportType: 'flood', severity: 'high', lat: 14.1, lng: 122.9 },
  ...{ submittedAt: 1000, status: 'assigned' },
}
const show = (reports: MyReport[]) => (
  <MemoryRouter>
    <ResponderNotice reports={reports} />
  </MemoryRouter>
)

beforeEach(() => {
  localStorage.clear()
  call.mockReset().mockResolvedValue({})
})

it('tells each message of the office once, before the good news', () => {
  const { rerender } = render(show([{ ...report, officeWroteAt: 2000 }]))
  expect(screen.getByRole('dialog', { name: 'The office wrote to you' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  rerender(show([{ ...report, officeWroteAt: 3000 }]))
  expect(screen.getByRole('dialog', { name: 'The office wrote to you' })).toBeVisible()
})

const asks = (at: number) => ({
  talk: [{ id: 'q', from: 'office', ready: 'safe', words: 'Are you safe where you are?', at }].map(
    (one) => ({ ...one, kind: 'yes_no' }),
  ),
})

it('is answered right there, and somebody in danger gets the 911 button', async () => {
  call.mockImplementation((name) =>
    Promise.resolve(name === 'requestLookup' ? asks(2000) : { at: 2500 }),
  )
  render(show([{ ...report, officeWroteAt: 2000, talkAt: 2000 }]))
  expect(await screen.findByText('Are you safe where you are?')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'No' }))
  expect(await screen.findByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911')
  expect(call).toHaveBeenCalledWith(
    'writeToOffice',
    expect.objectContaining({ publicRef: 'abcd1234', words: 'No' }),
  )
})

it('keeps the place of the question until it is there, and a tap meant for what was there is no answer', async () => {
  let arrive: (data: unknown) => void = () => undefined
  call.mockImplementation((name) =>
    name === 'requestLookup'
      ? new Promise((resolve) => (arrive = resolve))
      : Promise.resolve({ at: 2500 }),
  )
  render(show([{ ...report, officeWroteAt: 2000, talkAt: 2000 }]))
  expect(screen.getByText('Getting the message of the office…')).toBeVisible()
  await waitFor(() => {
    expect(call).toHaveBeenCalled()
  })
  arrive(asks(2000))
  // `detail` is the number of taps by a finger.
  fireEvent.click(await screen.findByRole('button', { name: 'No' }), { detail: 1 })
  expect(call).not.toHaveBeenCalledWith('writeToOffice', expect.anything())
  await new Promise((resolve) => setTimeout(resolve, 650))
  fireEvent.click(screen.getByRole('button', { name: 'No' }), { detail: 1 })
  expect(await screen.findByRole('link', { name: 'Call 911' })).toBeVisible()
})

it('is not asked again on the card at home once it is answered', () => {
  const asked = { ...report, lastStatusAt: 1500, officeWroteAt: 2000 }
  const question = { id: 'q', from: 'office', words: 'Are you safe?', at: 2000, kind: 'yes_no' }
  const answer = { id: 'a', from: 'citizen', words: 'Yes', at: 2500, kind: 'words' }
  saveStory('abcd1234', toStory({ talk: [question] }))
  render(
    <MemoryRouter>
      <YourReportCard reports={[asked]} />
    </MemoryRouter>,
  )
  expect(screen.getByText('The office asks you something')).toBeVisible()
  act(() => {
    saveStory('abcd1234', toStory({ talk: [question, answer] }))
  })
  expect(screen.queryByText('The office asks you something')).toBeNull()
})

it('comes back when the words of the office were never shown', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  call.mockRejectedValue(new Error('unavailable'))
  const first = render(show([{ ...report, officeWroteAt: 2000, talkAt: 2000 }]))
  await waitFor(() => {
    expect(warn).toHaveBeenCalled()
  })
  fireEvent.click(screen.getByRole('button', { name: 'View report' }))
  first.unmount()
  render(show([{ ...report, officeWroteAt: 2000 }]))
  expect(screen.getByRole('dialog', { name: 'The office wrote to you' })).toBeVisible()
  warn.mockRestore()
})

it('closes with Escape', () => {
  render(show([{ ...report, status: 'verified', officeWroteAt: 2000 }]))
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
})
