import { useEffect, useState, type RefObject } from 'react'
import L from 'leaflet'
import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'

const TOWN_ZOOM = 13

const PROVINCE_BOUNDS = CAMARINES_NORTE_MUNICIPALITIES.map(({ centroid }): [number, number] => [
  centroid.lat,
  centroid.lng,
])

type Spot = [lat: number, lng: number]

// Room around the pins for the town picker above and the card below.
const ROOM = {
  paddingTopLeft: [48, 90],
  paddingBottomRight: [48, 260],
} satisfies L.FitBoundsOptions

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
    map.fitBounds([[lat, lng], ...pins], { ...ROOM, animate: isAnimated, maxZoom: TOWN_ZOOM })
  } else {
    map.fitBounds(PROVINCE_BOUNDS, { ...ROOM, animate: isAnimated })
  }
}

/** Slides the map just enough that this pin is clear of the open card. */
export function showPin(map: L.Map, pin: Spot, isAnimated: boolean): void {
  map.panInside(pin, {
    paddingTopLeft: [48, 140],
    paddingBottomRight: [48, 340],
    animate: isAnimated,
  })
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
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(created)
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
