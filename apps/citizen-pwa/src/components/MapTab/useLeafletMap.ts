import { useEffect, useState, type RefObject } from 'react'
import L from 'leaflet'
import { MAP_TILES } from '@bantayog/shared-ui/map-tiles'
import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'

const TOWN_ZOOM = 13

const PROVINCE_BOUNDS = CAMARINES_NORTE_MUNICIPALITIES.map(({ centroid }): [number, number] => [
  centroid.lat,
  centroid.lng,
])

type Spot = [lat: number, lng: number]

/** A pin stands this tall above its spot. */
const PIN_HEIGHT = 60

/** Height of the buttons over the top of the map, which grow with the phone's text size. */
function topBarHeight(): number {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  return 12 + 2.75 * rem
}

/** Room around the pins for the buttons above and the card below, but never the whole map. */
function roomFor(map: L.Map): L.FitBoundsOptions {
  const { y: height } = map.getSize()
  return {
    paddingTopLeft: [48, Math.min(topBarHeight() + PIN_HEIGHT, height * 0.3)],
    paddingBottomRight: [48, Math.min(260, height * 0.5)],
  }
}

/** Shows a town with all its pins, or the whole province for ''. */
export function showTown(
  map: L.Map,
  townId: string,
  pins: readonly Spot[],
  isAnimated: boolean,
): void {
  const town = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === townId)
  if (town) {
    const { lat, lng } = town.centroid
    map.fitBounds([[lat, lng], ...pins], {
      ...roomFor(map),
      animate: isAnimated,
      maxZoom: TOWN_ZOOM,
    })
  } else {
    map.fitBounds(PROVINCE_BOUNDS, { ...roomFor(map), animate: isAnimated })
  }
}

/** Slides the map so this pin stands in the middle of what the open card leaves free. */
export function centerPin(map: L.Map, spot: Spot, cardHeight: number, isAnimated: boolean): void {
  const { x: width, y: height } = map.getSize()
  const top = topBarHeight()
  const { x, y } = map.latLngToContainerPoint(spot)
  // The spot is the pin's foot: half the pin lower than the middle.
  const middle = (top + height - cardHeight - 12) / 2 + PIN_HEIGHT / 2
  map.panBy([x - width / 2, y - middle], { animate: isAnimated })
}

/** Redraws when the zoom settles, for anything measured in screen pixels. */
export function useZoom(map: L.Map): number {
  const [zoom, setZoom] = useState(() => map.getZoom())
  useEffect(() => {
    function read(): void {
      setZoom(map.getZoom())
    }
    map.on('zoomend', read)
    return () => {
      map.off('zoomend', read)
    }
  }, [map])
  return zoom
}

export function useLeafletMap(
  elementRef: RefObject<HTMLDivElement | null>,
  onBackgroundTap: () => void,
): L.Map | null {
  const [map, setMap] = useState<L.Map | null>(null)

  useEffect(() => {
    const element = elementRef.current
    if (!element) return undefined
    const created = L.map(element, { zoomControl: false, attributionControl: false })
    L.tileLayer(MAP_TILES.url, MAP_TILES).addTo(created)
    created.on('click', onBackgroundTap)
    setMap(created)
    const observer = new ResizeObserver(() => {
      created.invalidateSize()
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      created.off()
      created.remove()
      setMap(null)
    }
  }, [elementRef, onBackgroundTap])

  return map
}
