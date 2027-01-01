import '@testing-library/jest-dom/vitest'
import { expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { Shelter, TownNumber } from '@bantayog/shared-validators'
import { TownHelp } from './TownHelp'

const place = (more: Partial<Shelter>): Shelter => ({
  ...{ id: 'a', name: 'Daet Gym', state: 'open', updatedAt: Date.now() - 120_000 },
  ...more,
})
const page = (shelters: Shelter[], numbers: TownNumber[] = [], isKnown = true) => (
  <TownHelp townId="daet" help={{ shelters, numbers, isKnown }} here={{ lat: 14.1, lng: 122.9 }} />
)
const cards = () => screen.getAllByRole('listitem').map((item) => within(item))
const at = { location: { lat: 14.1, lng: 122.91 } }

it('shows the way only to a place that takes people', () => {
  render(
    page([
      place(at),
      place({ id: 'b', name: 'School', state: 'full', barangay: 'Lag-on' }),
      place({ id: 'c', name: 'Church', state: 'ready', barangay: 'Borabod' }),
    ]),
  )
  expect(screen.getByRole('heading', { name: 'Where to bring people in Daet' })).toBeVisible()
  const [gym, school, church] = cards()
  expect(gym?.getByRole('link', { name: 'Show the way: Daet Gym' })).toHaveAttribute(
    'href',
    expect.stringContaining(encodeURIComponent('14.1,122.91')),
  )
  expect(gym?.getByText(/1\.1 km from you/)).toBeVisible()
  expect(school?.getByText('Full. Choose another one.')).toBeVisible()
  expect(school?.queryByRole('link')).toBeNull()
  expect(church?.getByText('Not open. Ask the office first.')).toBeVisible()
  expect(church?.queryByRole('link')).toBeNull()
})

it('keeps every place where it is while the page is open', () => {
  const school = place({ id: 'b', name: 'School', barangay: 'Lag-on' })
  const { rerender } = render(page([school, place({ ...at, state: 'full' })]))
  rerender(page([place(at), { ...school, state: 'full' }]))
  const [first, second] = cards()
  expect(first?.getByText('School')).toBeVisible()
  expect(second?.getByRole('link', { name: 'Show the way: Daet Gym' })).toBeVisible()
})

it('does not call a place open on the word of yesterday', () => {
  render(page([place({ ...at, updatedAt: Date.now() - 20 * 3_600_000 })]))
  expect(screen.queryByText('Open now')).toBeNull()
  expect(screen.getByText(/^Was open .* Call first\.$/)).toBeVisible()
})

it('never says that there is no place before it knows', () => {
  render(page([], [], false))
  expect(screen.queryByText(/listed no evacuation center/)).toBeNull()
  expect(screen.getByText('Not loaded yet. Call the office.')).toBeVisible()
})

it('calls the number, whatever way it was written, and shows it for the radio', () => {
  render(page([], [{ id: 'f', name: 'Daet Fire Station', phone: '(054) 721-0000', updatedAt: 1 }]))
  expect(screen.getByText(/has listed no evacuation center/)).toBeVisible()
  const call = screen.getByRole('link', { name: /Daet Fire Station/ })
  expect(call).toHaveAttribute('href', 'tel:0547210000')
  expect(call).toHaveTextContent('(054) 721-0000')
})
