import { useRef } from 'react'
import { MapContainer, useMapEvents } from 'react-leaflet'
import { MapPin } from 'lucide-react'
import { kmBetween, type Place } from '../../lib/incidents'
import { TOWNS } from '../../lib/scope'
import { Tiles } from './Tiles'

const SLIP_KM = 0.003

function Centre({ from, onMove }: { from: Place; onMove: (place: Place) => void }) {
  const last = useRef(from)
  useMapEvents({
    moveend: (e) => {
      const map = e.target as { getCenter: () => Place }
      const { lat, lng } = map.getCenter()
      // Zooming in to have a look does not say that the pin is right.
      if (kmBetween(last.current, { lat, lng }) < SLIP_KM) return
      last.current = { lat, lng }
      onMove(last.current)
    },
  })
  return null
}

/** The pin stays in the middle and the map moves under it, so it works with one thumb or the arrow keys. */
export default function PlaceMap({
  start,
  townId,
  onMove,
}: {
  start: Place | undefined
  townId: string
  onMove: (place: Place) => void
}) {
  const from = start ??
    TOWNS.find(({ id }) => id === townId)?.centroid ?? { lat: 14.11, lng: 122.95 }
  return (
    <div className="relative h-full w-full">
      <MapContainer
        center={[from.lat, from.lng]}
        zoom={start ? 16 : 13}
        className="h-full w-full"
        // Zooming keeps the middle where it is, so the pin does not slip.
        scrollWheelZoom="center"
        doubleClickZoom="center"
        touchZoom="center"
      >
        <Tiles />
        <Centre from={from} onMove={onMove} />
      </MapContainer>
      <MapPin
        size={44}
        strokeWidth={2.2}
        fill="#ffb84d"
        color="#0a0d13"
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 z-[500] -translate-x-1/2 -translate-y-[92%]"
      />
    </div>
  )
}
