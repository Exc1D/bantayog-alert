import { useEffect, useRef } from 'react'
import type { TileErrorEvent } from 'leaflet'
import { TileLayer } from 'react-leaflet'
import { MAP_TILES } from '@bantayog/shared-ui/map-tiles'

// The light map with its colours turned around: water stays blue, land goes dark.
// Any dimmer and the names of the outer barangays drop below a contrast of 4.5.
const DARK = '[filter:invert(1)_hue-rotate(180deg)_saturate(0.5)_brightness(1.2)]'

const RETRY_MS = 10_000
// The map server is run by volunteers. When it stays away, ask less often.
const SLOWEST_RETRY_MS = 30_000

/** Leaflet asks for each picture only once, so a map opened without a line stays empty. */
function useMissing() {
  const missing = useRef(new Set<HTMLImageElement>())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const wait = useRef(RETRY_MS)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    [],
  )
  const askAgain = () => {
    timer.current = undefined
    wait.current = Math.min(wait.current * 2, SLOWEST_RETRY_MS)
    const tiles = [...missing.current].filter((tile) => tile.isConnected)
    missing.current.clear()
    for (const tile of tiles) {
      const { src } = tile
      tile.src = src
    }
  }
  return {
    failed: (tile: HTMLImageElement) => {
      missing.current.add(tile)
      timer.current ??= setTimeout(askAgain, wait.current)
    },
    arrived: () => {
      wait.current = RETRY_MS
    },
  }
}

/** `onDrawn` tells whether the pictures arrive. */
export function Tiles({ onDrawn }: { onDrawn?: (drawn: boolean) => void }) {
  const missing = useMissing()
  return (
    <TileLayer
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      {...MAP_TILES}
      className={DARK}
      eventHandlers={{
        tileload: () => {
          missing.arrived()
          onDrawn?.(true)
        },
        tileerror: ({ tile }: TileErrorEvent) => {
          missing.failed(tile)
          onDrawn?.(false)
        },
      }}
    />
  )
}
