import { act, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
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
