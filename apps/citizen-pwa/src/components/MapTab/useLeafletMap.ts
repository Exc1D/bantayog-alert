import { useEffect, useState, type RefObject } from 'react'
import L from 'leaflet'
import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'

const TOWN_ZOOM = 13

const PROVINCE_BOUNDS = CAMARINES_NORTE_MUNICIPALITIES.map(({ centroid }): [number, number] => [
  centroid.lat,
  centroid.lng,
])

/** Moves the map to a town, or shows the whole province for ''. */
export function showTown(map: L.Map, townId: string, isAnimated: boolean): void {
  const town = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === townId)
  if (town) {
    map.setView([town.centroid.lat, town.centroid.lng], TOWN_ZOOM, { animate: isAnimated })
  } else {
    // The bottom room is for the card.
    map.fitBounds(PROVINCE_BOUNDS, {
      animate: isAnimated,
      paddingTopLeft: [40, 90],
      paddingBottomRight: [40, 240],
    })
  }
}

export function useLeafletMap(
  elementRef: RefObject<HTMLDivElement | null>,
  onBackgroundTap: () => void,
): L.Map | null {
  const [map, setMap] = useState<L.Map | null>(null)

  useEffect(() => {
    const element = elementRef.current
    if (!element) return undefined
    const created = L.map(element, { zoomControl: false })
    created.attributionControl.setPosition('topright')
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
    }).addTo(created)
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
