import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../hooks/useLanguage.js'

const town = vi.hoisted<{ record: unknown }>(() => ({ record: {} }))
vi.mock('../hooks/useTownRecord.js', () => ({
  useTownRecord: (id: string | undefined) => (id === undefined ? undefined : town.record),
}))

import { ClosedRoads } from './ClosedRoads.js'

const HOUR = 60 * 60_000
const road = (change = {}) => ({
  ...{ name: 'Bagasbas bridge', state: 'closed', location: { lat: 14.13, lng: 122.98 } },
  ...{ updatedAt: Date.now(), ...change },
})
const show = (roads: object, townId: string | undefined = 'daet') => {
  town.record = { roads }
  render(
    <MemoryRouter>
      <ClosedRoads townId={townId} />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  setLanguage('en')
})

describe('ClosedRoads', () => {
  it('names the road, says who gets through, and opens it on the map', () => {
    show({ b: road({ state: 'trucks', note: 'Water up to the knee' }) })
    const link = screen.getByRole('link', { name: /Bagasbas bridge/ })
    expect(link).toHaveTextContent('Only trucks get through.')
    expect(link).toHaveTextContent('Water up to the knee')
    expect(link).toHaveAttribute('href', '/map?municipality=Daet&pin=b')
    expect(screen.getByText(/Other roads may be closed too/)).toBeInTheDocument()
  })

  it('does not say that an old one is still closed, nor that it is open', () => {
    show({ b: road({ updatedAt: Date.now() - 13 * HOUR }) })
    const link = screen.getByRole('link')
    expect(link).toHaveTextContent(/It was closed .+\. Nobody said since if it is open\./)
    expect(link).not.toHaveTextContent('Nobody gets through')
  })

  it('says nothing at all when no road is marked: that is not good news', () => {
    show({})
    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('speaks Filipino', () => {
    setLanguage('fil')
    show({ b: road() })
    expect(
      screen.getByRole('heading', { name: 'Mga daan na dapat bantayan sa Daet' }),
    ).toBeInTheDocument()
  })
})
