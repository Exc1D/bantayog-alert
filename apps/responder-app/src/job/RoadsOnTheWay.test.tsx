import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { saysRoadBlocked } from '@bantayog/shared-validators'
import { CANNOT_GO_ON, TO_SAY } from '../lib/words'
import type { Job } from '../data/job'
import { keepBeeping } from '../lib/alarm'
import { RoadJustClosed, RoadsOnTheWay } from './RoadsOnTheWay'

const town = vi.hoisted<{ roads: Record<string, unknown> }>(() => ({ roads: {} }))
const jobs = vi.hoisted<{ open: unknown[] }>(() => ({ open: [] }))
vi.mock('../hooks/useTownRecord', () => ({
  // The bridge belongs to a town that they only drive through.
  useTownRecords: (_: string, ids: string) =>
    ids.includes('vinzons') ? [{ townId: 'vinzons', record: town }] : [],
}))
vi.mock('../data/Jobs', () => ({ useJobs: () => jobs }))
vi.mock('../hooks/useMyPlace', () => ({ useMyPlace: () => ({ lat: 14.1, lng: 122.97 }) }))
vi.mock('../lib/alarm', () => ({ keepBeeping: vi.fn() }))

const bridge = {
  ...{ name: 'Bagasbas bridge', state: 'closed', note: 'Water over it', updatedAt: Date.now() },
  location: { lat: 14.13, lng: 122.97 },
}
const job = {
  townId: 'daet',
  location: { lat: 14.16, lng: 122.97 },
  stage: 'on_the_way',
} as unknown as Job

const show = (what: ReactNode, page = '/') =>
  render(<MemoryRouter initialEntries={[page]}>{what}</MemoryRouter>)

beforeEach(() => {
  vi.clearAllMocks()
  town.roads = {}
  jobs.open = []
})

it('names a closed road near the way, in any town, with its note', () => {
  town.roads = { b: bridge, far: { ...bridge, name: 'Far', location: { lat: 14.3, lng: 122.7 } } }
  show(<RoadsOnTheWay job={job} />)
  expect(screen.getByText('Bagasbas bridge is closed. Water over it')).toBeInTheDocument()
  expect(screen.queryByText(/Far/)).toBeNull()
})

it('never takes more than two lines, and the newest comes first', () => {
  const others = ['A', 'C'].map((name) => [name, { ...bridge, name, updatedAt: 1 }])
  town.roads = { ...Object.fromEntries(others), b: bridge } as Record<string, unknown>
  show(<RoadsOnTheWay job={job} />)
  expect(screen.getByRole('status')).toHaveTextContent(
    /^Bagasbas bridge is closed2 more closed roads$/,
  )
  expect(screen.getByRole('link')).toHaveAttribute('href', '/around#roads')
})

it('says nothing any more once they are there by their own word', () => {
  town.roads = { b: bridge }
  show(<RoadsOnTheWay job={{ ...job, now: 'at_scene' } as unknown as Job} />)
  expect(screen.queryByText(/closed/)).toBeNull()
})

it('sounds once on any page while they drive, also before the office has their tap', () => {
  jobs.open = [{ ...job, stage: 'said_yes', now: 'said_yes' }]
  town.roads = { b: bridge }
  const { unmount } = show(<RoadJustClosed />, '/me')
  expect(keepBeeping).not.toHaveBeenCalled()
  unmount()
  jobs.open = [{ ...job, stage: 'said_yes', now: 'on_the_way' }]
  const again = show(<RoadJustClosed />, '/me')
  expect(keepBeeping).toHaveBeenCalledOnce()
  expect(screen.getByRole('alert')).toHaveTextContent('Bagasbas bridge is closed')
  again.unmount()
  show(<RoadJustClosed />)
  expect(keepBeeping).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('is no second line on the job itself, which names the road', () => {
  jobs.open = [{ ...job, id: 'd1', now: 'on_the_way' }]
  town.roads = { b: bridge }
  show(<RoadJustClosed />, '/dispatches/d1')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('does not call an old word certain', () => {
  town.roads = { b: { ...bridge, updatedAt: Date.now() - 13 * 3_600_000 } }
  show(<RoadsOnTheWay job={job} />)
  expect(screen.getByText(/was closed 13 h ago. Ask the office/)).toBeInTheDocument()
})

it('has words that let the office mark the road', () => {
  expect(CANNOT_GO_ON.filter(saysRoadBlocked)).toHaveLength(1)
  expect(TO_SAY.filter(saysRoadBlocked)).toHaveLength(1)
})
