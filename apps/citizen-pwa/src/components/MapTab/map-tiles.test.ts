import L from 'leaflet'
import { expect, it } from 'vitest'
import { MAP_TILES } from '@bantayog/shared-ui/map-tiles'

it('tells the map server which site asks, whatever the page forbids', () => {
  const map = L.map(document.createElement('div')).setView([14.11, 122.95], 12)
  const layer = L.tileLayer(MAP_TILES.url, MAP_TILES).addTo(map)
  const coords = Object.assign(L.point(13790, 7544), { z: 14 })
  const tile = (
    layer as unknown as { createTile: (at: L.Coords, done: () => void) => HTMLImageElement }
  ).createTile(coords, () => undefined)
  // Without it OpenStreetMap answers with a picture that says "Access blocked".
  expect(tile.referrerPolicy).toBe('strict-origin-when-cross-origin')
  expect(tile.src).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/13790\/7544\.png$/)
})
