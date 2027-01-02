import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const fake = vi.hoisted<{ phonesReady: ReturnType<typeof vi.fn>; scope: object }>(() => ({
  phonesReady: vi.fn(),
  scope: { level: 'province' },
}))
vi.mock('../services/callables', () => ({ callables: { phonesReady: fake.phonesReady } }))
vi.mock('../data/LiveData', () => ({ useLive: () => ({ scope: fake.scope }) }))

import { PhonesInTown, WhoHearsIt } from '../screens/public/PhonesThatRing'

beforeEach(() => {
  fake.phonesReady.mockResolvedValue({ towns: { daet: 130, labo: 0 }, anywhere: 4 })
})

it('says before it is sent how many phones ring, and that others must be told too', async () => {
  render(<WhoHearsIt townIds={['daet']} />)
  expect(await screen.findByText(/^134 phones ring for it\..*call the barangays too/)).toBeVisible()
})

it('warns when nobody would hear it', async () => {
  fake.phonesReady.mockResolvedValue({ towns: { labo: 0 }, anywhere: 0 })
  render(<WhoHearsIt townIds={['labo']} />)
  expect(await screen.findByText(/^Nobody there lets their phone ring yet/)).toBeVisible()
})

it('says nothing that it does not know', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  fake.phonesReady.mockRejectedValue(new Error('offline'))
  const { container } = render(<WhoHearsIt townIds={['daet']} />)
  await vi.waitFor(() => {
    expect(fake.phonesReady).toHaveBeenCalled()
  })
  expect(container).toBeEmptyDOMElement()
})

it('counts a town for the town, and all of them for the province', async () => {
  const view = render(<PhonesInTown />)
  expect(await screen.findByText('134 phones ring when you warn the public.')).toBeVisible()
  view.unmount()
  fake.scope = { level: 'town', townId: 'labo' }
  render(<PhonesInTown />)
  expect(await screen.findByText('4 phones ring when you warn the public.')).toBeVisible()
})
