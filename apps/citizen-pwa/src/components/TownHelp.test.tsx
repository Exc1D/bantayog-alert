import '@testing-library/jest-dom/vitest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MoreNumbers, PlacesToGo } from './TownHelp.js'

let record: Record<string, unknown> | undefined
vi.mock('../hooks/useTownRecord.js', () => ({ useTownRecord: () => record }))

const updatedAt = Date.now() - 600_000
const gym = { name: 'Daet Gym', state: 'open', barangay: 'Lag-on', updatedAt }

beforeEach(() => {
  record = undefined
})

describe('where people can go', () => {
  it('shows the way to an open place, and to no other', () => {
    record = {
      shelters: {
        a: { ...gym, location: { lat: 14.1, lng: 122.9 } },
        b: { name: 'School', state: 'full', updatedAt },
        c: { name: 'Church', state: 'ready', updatedAt },
      },
    }
    render(<PlacesToGo townId="daet" isEmergency />)
    expect(screen.getByRole('heading', { name: 'Where to go in Daet' })).toBeVisible()
    const [way, ...more] = screen.getAllByRole('link')
    expect(way).toHaveAccessibleName('Show me the way to Daet Gym')
    expect(way).toHaveAttribute('href', expect.stringContaining(encodeURIComponent('14.1,122.9')))
    expect(more).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '2 more: 1 full, 1 not open' }))
    expect(screen.getByText('Full. Go to another one.')).toBeVisible()
    expect(screen.getByText('Not open yet. Do not go here.')).toBeVisible()
    expect(screen.queryByText(/None is open yet/)).toBeNull()
  })

  it('looks a place without a pin up by its name and town', () => {
    record = { shelters: { a: gym } }
    render(<PlacesToGo townId="daet" isEmergency />)
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      expect.stringContaining(encodeURIComponent('Daet Gym, Lag-on, Daet, Camarines Norte')),
    )
  })

  it('says in an emergency that nothing is open or known, and where to ask', () => {
    record = { shelters: { a: { ...gym, state: 'ready' } } }
    const { rerender } = render(<PlacesToGo townId="daet" isEmergency />)
    expect(screen.getByText('None is open yet. Listen to your barangay.')).toBeVisible()
    record = undefined
    rerender(<PlacesToGo townId="daet" isEmergency />)
    expect(screen.getByText(/Ask your barangay where to go/)).toBeVisible()
    rerender(<PlacesToGo townId={undefined} isEmergency />)
    expect(screen.getByText(/Choose your town/)).toBeVisible()
  })

  it('stays away on a calm day when the town listed nothing', () => {
    const { container } = render(<PlacesToGo townId="daet" isEmergency={false} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('does not claim that a place is open without internet, or long after it was said', () => {
    record = { shelters: { a: { ...gym, updatedAt: Date.now() - 20 * 3_600_000 } } }
    const { unmount } = render(<PlacesToGo townId="daet" isEmergency />)
    expect(screen.getByText(/^Was open /)).toBeVisible()
    expect(screen.queryByText('Open now')).toBeNull()
    unmount()
    record = { shelters: { a: gym } }
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(<PlacesToGo townId="daet" isEmergency />)
    expect(screen.getByText(/^Was open /)).toBeVisible()
    expect(screen.getByText(/The map needs internet/)).toBeVisible()
    vi.restoreAllMocks()
  })

  it('shows every open place at once in an emergency, and opens a long list on a tap', () => {
    record = {
      shelters: Object.fromEntries(
        [1, 2, 3, 4, 5].map((n) => [n, { ...gym, name: `P${String(n)}` }]),
      ),
    }
    const { unmount } = render(<PlacesToGo townId="daet" isEmergency />)
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    unmount()
    render(<PlacesToGo townId="daet" isEmergency={false} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: '2 more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
  })
})

it('calls the police, the fire station and the hospital of the town', () => {
  record = { numbers: { f: { name: 'Daet Fire Station', phone: '(054) 721-0000', updatedAt } } }
  render(<MoreNumbers townId="daet" />)
  expect(screen.getByRole('link', { name: 'Call Daet Fire Station' })).toHaveAttribute(
    'href',
    'tel:0547210000',
  )
})
