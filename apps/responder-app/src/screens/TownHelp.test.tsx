import '@testing-library/jest-dom/vitest'
import { expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { Shelter } from '@bantayog/shared-validators'
import { TownHelp } from './TownHelp'

const place = (more: Partial<Shelter>): Shelter => ({
  ...{ id: 'a', name: 'Daet Gym', state: 'open', updatedAt: Date.now() - 120_000 },
  ...more,
})

it('shows the way only to a place that takes people', () => {
  const shelters = [
    place({ location: { lat: 14.1, lng: 122.9 } }),
    place({ id: 'b', name: 'School', state: 'full', barangay: 'Lag-on' }),
    place({ id: 'c', name: 'Church', state: 'ready', barangay: 'Borabod' }),
  ]
  render(<TownHelp shelters={shelters} numbers={[]} />)
  const [gym, school, church] = screen.getAllByRole('listitem').map((item) => within(item))
  expect(gym?.getByRole('link', { name: 'Show the way: Daet Gym' })).toHaveAttribute(
    'href',
    expect.stringContaining(encodeURIComponent('14.1,122.9')),
  )
  expect(school?.getByText('Full. Choose another one.')).toBeVisible()
  expect(school?.queryByRole('link')).toBeNull()
  expect(church?.getByText('Not open. Ask the office first.')).toBeVisible()
  expect(church?.queryByRole('link')).toBeNull()
})

it('calls the number, whatever way it was written', () => {
  const fire = { id: 'f', name: 'Daet Fire Station', phone: '(054) 721-0000', updatedAt: 1 }
  render(<TownHelp shelters={[]} numbers={[fire]} />)
  expect(screen.getByText(/has listed no evacuation center/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Daet Fire Station' })).toHaveAttribute(
    'href',
    'tel:0547210000',
  )
})
