import '@testing-library/jest-dom/vitest'
import { act, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { saysRoadBlocked } from '@bantayog/shared-validators'
import { CANNOT_GO_ON, TO_SAY } from '../lib/words'
import type { Job } from '../data/job'
import { keepBeeping } from '../lib/alarm'
import { RoadsOnTheWay } from './RoadsOnTheWay'

const town = vi.hoisted<{ roads: Record<string, unknown> }>(() => ({ roads: {} }))
vi.mock('../hooks/useTownRecord', () => ({ useTownRecord: () => town }))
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

beforeEach(() => {
  vi.clearAllMocks()
  town.roads = {}
})

it('names a closed road near the way, and sounds once for it', () => {
  town.roads = { b: bridge, far: { ...bridge, name: 'Far', location: { lat: 14.3, lng: 122.7 } } }
  const { unmount } = render(<RoadsOnTheWay job={job} />)
  expect(screen.getByText('Bagasbas bridge is closed. Water over it')).toBeInTheDocument()
  expect(screen.queryByText(/Far/)).toBeNull()
  expect(keepBeeping).toHaveBeenCalledOnce()
  unmount()
  render(<RoadsOnTheWay job={job} />)
  expect(keepBeeping).toHaveBeenCalledOnce()
})

it('says nothing any more once they are there', () => {
  town.roads = { b: bridge }
  act(() => {
    render(<RoadsOnTheWay job={{ ...job, stage: 'at_scene' }} />)
  })
  expect(screen.queryByText(/closed/)).toBeNull()
})

it('does not call an old word certain', () => {
  town.roads = { b: { ...bridge, updatedAt: Date.now() - 13 * 3_600_000 } }
  render(<RoadsOnTheWay job={job} />)
  expect(screen.getByText(/was closed 13 h ago. Ask the office/)).toBeInTheDocument()
})

it('has words that let the office mark the road', () => {
  expect(CANNOT_GO_ON.filter(saysRoadBlocked)).toHaveLength(1)
  expect(TO_SAY.filter(saysRoadBlocked)).toHaveLength(1)
})
