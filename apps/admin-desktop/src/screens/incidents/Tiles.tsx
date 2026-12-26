import { TileLayer } from 'react-leaflet'
import { MAP_TILES } from '@bantayog/shared-ui/map-tiles'

// The light map with its colours turned around: water stays blue, land goes dark.
const DARK = '[filter:invert(1)_hue-rotate(180deg)_saturate(0.5)_brightness(0.85)_contrast(0.9)]'

export const Tiles = () => (
  <TileLayer
    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    {...MAP_TILES}
    className={DARK}
  />
)
