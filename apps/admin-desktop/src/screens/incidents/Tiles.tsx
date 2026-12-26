import { TileLayer } from 'react-leaflet'
import { MAP_TILES } from '@bantayog/shared-ui/map-tiles'

// The light map with its colours turned around: water stays blue, land goes dark.
// Any dimmer and the names of the outer barangays drop below a contrast of 4.5.
const DARK = '[filter:invert(1)_hue-rotate(180deg)_saturate(0.5)_brightness(1.2)]'

/** `onDrawn` tells whether the pictures arrive. */
export const Tiles = ({ onDrawn }: { onDrawn?: (drawn: boolean) => void }) => (
  <TileLayer
    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    {...MAP_TILES}
    className={DARK}
    eventHandlers={{ tileload: () => onDrawn?.(true), tileerror: () => onDrawn?.(false) }}
  />
)
