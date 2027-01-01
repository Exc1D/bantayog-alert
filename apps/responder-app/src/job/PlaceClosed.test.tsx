import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'

const help = vi.hoisted(() => ({ now: { shelters: [] as unknown[], numbers: [], isKnown: true } }))
vi.mock('../hooks/useTownHelp', () => ({ useTownHelp: () => help.now }))
vi.mock('../hooks/useOffice', () => ({
  useOffice: () => ({ name: 'Daet MDRRMO', phone: '0547211216' }),
}))
const beeps = vi.hoisted(() => vi.fn(() => vi.fn()))
vi.mock('../lib/alarm', () => ({ keepBeeping: beeps, tick: vi.fn() }))

import { goTo } from '../data/going-to'
import { PlaceClosed } from './PlaceClosed'

const place = (id: string, state: string, lng: number) => ({
  ...{ id, state, name: id, updatedAt: Date.now(), location: { lat: 14.1, lng } },
})
const set = (...shelters: unknown[]) => {
  help.now = { ...help.now, shelters }
}

afterEach(() => {
  act(() => {
    goTo(null)
  })
})

it('says so with a sound when the place they drive to fills up, and names the nearest open one', () => {
  set(place('Gym', 'open', 122.9))
  goTo({ townId: 'daet', id: 'Gym', name: 'Gym' })
  const { rerender } = render(<PlaceClosed />)
  expect(screen.queryByRole('alert')).toBeNull()

  set(place('Gym', 'full', 122.9), place('Far', 'open', 123.2), place('School', 'open', 122.91))
  rerender(<PlaceClosed />)
  expect(screen.getByRole('alert')).toHaveTextContent('Gym is full now. Go to School.')
  expect(beeps).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('link', { name: 'Route' }), { detail: 0 })
})

it('sends nobody to a place on the word of yesterday while another was named today', () => {
  const old = { ...place('Near', 'open', 122.9), updatedAt: Date.now() - 20 * 3_600_000 }
  set(place('Gym', 'full', 122.9), old, place('Far', 'open', 123.2))
  goTo({ townId: 'daet', id: 'Gym', name: 'Gym' })
  const { rerender } = render(<PlaceClosed />)
  expect(screen.getByRole('alert')).toHaveTextContent('Go to Far.')

  set(place('Gym', 'full', 122.9), old)
  rerender(<PlaceClosed />)
  expect(screen.getByRole('alert')).toHaveTextContent(/Near was open .* Call first\./)
  expect(screen.queryByRole('link', { name: 'Route' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Call Daet MDRRMO' })).toHaveAttribute(
    'href',
    'tel:0547211216',
  )
})

it('stays silent while nothing is known', () => {
  help.now = { shelters: [], numbers: [], isKnown: false }
  goTo({ townId: 'daet', id: 'Gym', name: 'Gym' })
  render(<PlaceClosed />)
  expect(screen.queryByRole('alert')).toBeNull()
})
