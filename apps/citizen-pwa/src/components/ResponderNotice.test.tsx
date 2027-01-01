import { beforeEach, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { MyReport } from './MapTab/types.js'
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
