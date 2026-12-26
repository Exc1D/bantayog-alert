import { useEffect, useMemo } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import L from 'leaflet'
import { MapContainer, Marker, TileLayer, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { User } from 'lucide-react'
import { typeIcon } from '../../ui/type-icons'
import { isLifeAtRisk, type LifeSafety, type Place, type Severity } from '../../lib/incidents'
import { TOWNS } from '../../lib/scope'
import { placeLine, typeName } from '../../lib/words'

export interface Pin {
  id: string
  type: string
  severity: Severity
  town: string
  barangay: string
  place?: Place
  lifeSafety?: LifeSafety
}

export interface PersonPin {
  uid: string
  name: string
  place: Place
  going: boolean
}

const RING = { high: '#ff5a4f', medium: '#ffb84d', low: '#93a0b5' }

function incidentIcon(pin: Pin, selected: boolean): L.DivIcon {
  const Icon = typeIcon(pin.type)
  const size = selected ? 46 : 34
  const color = RING[pin.severity]
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: renderToStaticMarkup(
      <span
        data-incident-id={pin.id}
        style={{
          display: 'grid',
          placeItems: 'center',
          width: size,
          height: size,
          borderRadius: 12,
          background: color,
          color: '#0a0d13',
          border: selected ? '3px solid #fff' : '2px solid #0a0d13',
          boxShadow: isLifeAtRisk(pin) ? `0 0 0 5px ${color}55` : 'none',
        }}
      >
        <Icon size={size * 0.55} strokeWidth={2.4} />
      </span>,
    ),
  })
}

function personIcon(going: boolean): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: renderToStaticMarkup(
      <span
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 26,
          height: 26,
          borderRadius: 13,
          background: going ? '#5ddb8b' : '#7fb2ff',
          color: '#0a0d13',
          border: '2px solid #0a0d13',
        }}
      >
        <User size={15} strokeWidth={2.6} />
      </span>,
    ),
  })
}

const PROVINCE: [number, number][] = TOWNS.map(({ centroid }) => [centroid.lat, centroid.lng])
const townDot = L.divIcon({ className: '', iconSize: [0, 0], html: '' })

/** Close in on the open incident, else on everything in view, else on the town. */
function Camera({
  on,
  all,
  townId,
}: {
  on: Place | undefined
  all: Place[]
  townId: string | undefined
}) {
  const map = useMap()
  // Only a change in which incidents there are moves the map, never a refresh.
  const around = JSON.stringify(all.map(({ lat: y, lng: x }) => [y, x]))
  const lat = on?.lat
  const lng = on?.lng
  useEffect(() => {
    // The pane may have changed size since the map was drawn.
    map.invalidateSize()
    if (lat !== undefined && lng !== undefined) {
      map.setView([lat, lng], 14)
      return
    }
    const town = TOWNS.find(({ id }) => id === townId)
    const places = JSON.parse(around) as [number, number][]
    if (places.length > 0) map.fitBounds(places, { padding: [70, 70], maxZoom: 14 })
    else if (town) map.setView([town.centroid.lat, town.centroid.lng], 12)
    else map.fitBounds(PROVINCE, { padding: [40, 40] })
  }, [map, lat, lng, townId, around])
  return null
}

export default function IncidentMap({
  pins,
  people = [],
  selectedId,
  townId,
  onPick,
}: {
  pins: Pin[]
  people?: PersonPin[]
  selectedId?: string | undefined
  townId?: string | undefined
  onPick?: (id: string) => void
}) {
  const icons = useMemo(
    () => new Map(pins.map((pin) => [pin.id, incidentIcon(pin, pin.id === selectedId)])),
    [pins, selectedId],
  )
  return (
    <MapContainer
      center={PROVINCE[0] ?? [14.1, 122.95]}
      zoom={11}
      className="h-full w-full"
      zoomControl
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
      />
      <Camera
        on={pins.find((pin) => pin.id === selectedId)?.place}
        all={pins.flatMap((pin) => (pin.place ? [pin.place] : []))}
        townId={townId}
      />
      {TOWNS.map((town) => (
        <Marker
          key={town.id}
          position={[town.centroid.lat, town.centroid.lng]}
          icon={townDot}
          interactive={false}
          keyboard={false}
        >
          <Tooltip permanent direction="center" className="town-label" pane="overlayPane">
            {town.label}
          </Tooltip>
        </Marker>
      ))}
      {pins.map((pin) => {
        const icon = icons.get(pin.id)
        if (!pin.place || !icon) return null
        const name = `${typeName(pin.type)}, ${placeLine(pin)}`
        return (
          <Marker
            key={pin.id}
            position={[pin.place.lat, pin.place.lng]}
            icon={icon}
            title={name}
            alt={name}
            zIndexOffset={pin.id === selectedId ? 1000 : 0}
            eventHandlers={{ click: () => onPick?.(pin.id) }}
          />
        )
      })}
      {people.map((person) => (
        <Marker
          key={person.uid}
          position={[person.place.lat, person.place.lng]}
          icon={personIcon(person.going)}
          title={person.name}
          alt={person.name}
        >
          <Tooltip direction="top" offset={[0, -12]}>
            {person.name}
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  )
}
