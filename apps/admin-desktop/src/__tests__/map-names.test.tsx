import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import IncidentMap from '../screens/incidents/IncidentMap'

/** The map pictures come and go without a line. */
function picture(what: 'load' | 'error') {
  const tile = document.querySelector('img.leaflet-tile')
  if (!tile) throw new Error('The map asked for no picture')
  act(() => {
    tile.dispatchEvent(new Event(what))
  })
}

it('writes the town names itself only while there are no map pictures', () => {
  render(<IncidentMap pins={[]} townId="daet" />)
  expect(screen.getByText('Talisay')).toBeInTheDocument()
  picture('load')
  expect(screen.queryByText('Talisay')).toBeNull()
})

it('asks again by itself for a picture that did not come', () => {
  vi.useFakeTimers()
  render(<IncidentMap pins={[]} townId="daet" />)
  const tile = document.querySelector<HTMLImageElement>('img.leaflet-tile')
  if (!tile) throw new Error('The map asked for no picture')
  const { src } = tile
  const asked = vi.spyOn(tile, 'src', 'set')
  picture('error')
  vi.advanceTimersByTime(9_000)
  expect(asked).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1_000)
  expect(asked).toHaveBeenCalledExactlyOnceWith(src)
  vi.useRealTimers()
})
