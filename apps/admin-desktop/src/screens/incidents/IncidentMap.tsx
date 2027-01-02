import { Fragment, useEffect, useMemo, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import L from 'leaflet'
import { MapContainer, Marker, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { isOldRoadWord, type ClosedRoad } from '@bantayog/shared-validators'
import { Ban, Navigation, Truck, User } from 'lucide-react'
import { useNow } from '../../data/useNow'
import { typeIcon } from '../../ui/type-icons'
import {
  isLifeAtRisk,
  type LifeSafety,
  type Place,
  type Severity,
  type What,
} from '../../lib/incidents'
import { besides, groupNear, spreadAround } from '../../lib/pins'
import { TOWNS } from '../../lib/scope'
import { roadWords } from '../../lib/roads'
import { count, DANGER, placeLine, typeName } from '../../lib/words'
import { Tiles } from './Tiles'

interface Pin extends What {
  id: string
  lifeSafety?: LifeSafety
}

interface PersonPin {
  uid: string
  name: string
  place: Place
  going: boolean
}

const RING = { high: '#ff5a4f', medium: '#ffb84d', low: '#93a0b5' }

/**
 * Colour alone never says it: high danger has a "!" on the right, low danger is
 * not filled in, and a pin that may be in the wrong place has a "?" on the left.
 */
function Mark({ sign, side }: { sign: string; side: 'left' | 'right' }) {
  return (
    <span
      style={{
        position: 'absolute',
        top: -8,
        [side]: -8,
        display: 'grid',
        placeItems: 'center',
        width: 19,
        height: 19,
        borderRadius: 10,
        background: '#fff',
        color: '#7a0c05',
        border: '2px solid #0a0d13',
        fontSize: 14,
        fontWeight: 900,
        lineHeight: 1,
      }}
    >
      {sign}
    </span>
  )
}

const HighMark = () => <Mark sign="!" side="right" />
const DoubtMark = () => <Mark sign="?" side="left" />

const pinLook = (severity: Severity) =>
  severity === 'low'
    ? { background: '#0a0d13', color: RING.low, border: `2px solid ${RING.low}` }
    : { background: RING[severity], color: '#0a0d13', border: '2px solid #0a0d13' }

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
          position: 'relative',
          display: 'grid',
          placeItems: 'center',
          width: size,
          height: size,
          borderRadius: 12,
          ...pinLook(pin.severity),
          ...(selected && { border: '3px solid #fff' }),
          boxShadow: isLifeAtRisk(pin) ? `0 0 0 5px ${color}55` : 'none',
        }}
      >
        <Icon size={size * 0.55} strokeWidth={2.4} />
        {pin.severity === 'high' && <HighMark />}
        {pin.doubt && <DoubtMark />}
      </span>,
    ),
  })
}

/** Free people are round and blue, people on a call are square and green. */
function PersonMark({ going }: { going: boolean }) {
  const Icon = going ? Navigation : User
  return (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 26,
        height: 26,
        borderRadius: going ? 6 : 13,
        background: going ? '#5ddb8b' : '#7fb2ff',
        color: '#0a0d13',
        border: '2px solid #0a0d13',
      }}
    >
      <Icon size={15} strokeWidth={2.6} aria-hidden="true" />
    </span>
  )
}

const personIcon = (going: boolean) =>
  L.divIcon({
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: renderToStaticMarkup(<PersonMark going={going} />),
  })
const PERSON = { going: personIcon(true), free: personIcon(false) }

/** Round like the sign on the road. What may be open again is not filled in. */
function RoadMark({ road, now }: { road: Pick<ClosedRoad, 'state' | 'updatedAt'>; now: number }) {
  const Icon = road.state === 'closed' ? Ban : Truck
  const color = road.state === 'closed' ? '#ff5a4f' : '#ffb84d'
  const isOld = isOldRoadWord(road, now)
  return (
    <span
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 28,
        height: 28,
        borderRadius: 14,
        background: isOld ? '#0a0d13' : '#fff',
        color: isOld ? color : '#7a0c05',
        border: `3px ${isOld ? 'dashed' : 'solid'} ${color}`,
      }}
    >
      <Icon size={17} strokeWidth={2.8} aria-hidden="true" />
    </span>
  )
}

const LINE = '#ffb84d'

/** From the real spot to a mark that had to move aside. Lies under the incidents. */
const leashIcon = ({ x, y }: { x: number; y: number }) =>
  L.divIcon({
    className: '',
    iconSize: [0, 0],
    html: renderToStaticMarkup(
      <svg
        aria-hidden="true"
        style={{ overflow: 'visible', display: 'block' }}
        width={1}
        height={1}
      >
        <line x2={x} y2={y} stroke="#0a0d13" strokeWidth={5} />
        <line x2={x} y2={y} stroke={LINE} strokeWidth={2.5} />
        <circle r={5} fill={LINE} stroke="#0a0d13" strokeWidth={2} />
      </svg>,
    ),
  })

const roadIcon = (road: ClosedRoad, now: number, { x, y }: { x: number; y: number }) =>
  L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14 - x, 14 - y],
    html: renderToStaticMarkup(
      <span role="img" aria-label={roadWords(road, now)}>
        <RoadMark {...{ road, now }} />
      </span>,
    ),
  })

/** Beside an incident and not under it: many roads are marked from one. Never on top of one. */
function RoadPins({ roads, others }: { roads: ClosedRoad[]; others: Place[] }) {
  const now = useNow(60_000)
  const map = useMap()
  const zoom = useMapZoom()
  const at = ({ lat, lng }: Place) => map.project([lat, lng], zoom)
  const aside = besides(
    roads.map(({ location }) => at(location)),
    others.map(at),
    TOUCHING_PX,
  )
  return roads.map((road, i) => {
    const move = aside[i] ?? { x: 0, y: 0 }
    const spot: [number, number] = [road.location.lat, road.location.lng]
    const isMoved = move.x !== 0 || move.y !== 0
    return (
      <Fragment key={road.id}>
        {isMoved && (
          <Marker
            position={spot}
            icon={leashIcon(move)}
            zIndexOffset={-2000}
            interactive={false}
            keyboard={false}
          />
        )}
        <Marker
          position={spot}
          icon={roadIcon(road, now, move)}
          zIndexOffset={aside[i] ? 2000 : -2000}
        >
          <Tooltip direction="top" offset={[move.x, move.y - 12]}>
            {roadWords(road, now)}
          </Tooltip>
        </Marker>
      </Fragment>
    )
  })
}

/** Several incidents under one mark, in the colour of the worst. */
function stackIcon(pins: Pin[]): L.DivIcon {
  const worst = (['high', 'medium', 'low'] as const).find((severity) =>
    pins.some((pin) => pin.severity === severity),
  )
  const color = RING[worst ?? 'low']
  return L.divIcon({
    className: '',
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    html: renderToStaticMarkup(
      <span
        style={{
          position: 'relative',
          display: 'grid',
          placeItems: 'center',
          width: 42,
          height: 42,
          borderRadius: 14,
          background: '#0a0d13',
          color,
          border: `3px double ${color}`,
          fontSize: 17,
          fontWeight: 700,
        }}
      >
        {pins.length}
        {worst === 'high' && <HighMark />}
      </span>,
    ),
  })
}

const PROVINCE: [number, number][] = TOWNS.map(({ centroid }) => [centroid.lat, centroid.lng])
const townDot = L.divIcon({ className: '', iconSize: [0, 0], html: '' })

const KEY_ROOM_PX = 210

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
    if (places.length > 0) {
      // Nothing may start out hidden behind the key.
      const left = map.getSize().x > KEY_ROOM_PX * 3 ? KEY_ROOM_PX : 40
      map.fitBounds(places, {
        paddingTopLeft: [left, 70],
        paddingBottomRight: [60, 50],
        maxZoom: 14,
      })
    } else if (town) map.setView([town.centroid.lat, town.centroid.lng], 12)
    else map.fitBounds(PROVINCE, { padding: [40, 40] })
  }, [map, lat, lng, townId, around])
  return null
}

type Placed = Pin & { place: Place }

// From here on, zooming in further does not pull pins apart any more.
const CLOSEST = 16
const TOUCHING_PX = 36

function useMapZoom(): number {
  const map = useMap()
  const [zoom, setZoom] = useState(map.getZoom())
  useMapEvents({
    zoomend: () => {
      setZoom(map.getZoom())
    },
  })
  return zoom
}

/** Pins that would cover each other share one mark, or stand in a ring when close in. */
function Pins({
  pins,
  selectedId,
  onPick,
}: {
  pins: Placed[]
  selectedId: string | undefined
  onPick: ((id: string) => void) | undefined
}) {
  const map = useMap()
  const zoom = useMapZoom()
  const icons = useMemo(
    () => new Map(pins.map((pin) => [pin.id, incidentIcon(pin, pin.id === selectedId)])),
    [pins, selectedId],
  )
  const groups = useMemo(
    () => groupNear(pins, (pin) => map.project([pin.place.lat, pin.place.lng], zoom), TOUCHING_PX),
    [pins, map, zoom],
  )
  const single = (pin: Placed, at: L.LatLngExpression) => {
    const name = `${typeName(pin.type)}, ${placeLine(pin)}. ${DANGER[pin.severity]}${pin.doubt ? '. Place not sure' : ''}`
    const icon = icons.get(pin.id)
    return (
      icon && (
        <Marker
          key={pin.id}
          position={at}
          icon={icon}
          title={name}
          alt={name}
          zIndexOffset={pin.id === selectedId ? 1000 : 0}
          eventHandlers={{ click: () => onPick?.(pin.id) }}
        />
      )
    )
  }
  return groups.flatMap((group) => {
    const [first] = group
    if (!first) return []
    const { lat, lng } = first.place
    if (group.length === 1) return [single(first, [lat, lng])]
    if (zoom >= CLOSEST) {
      const ring = spreadAround(map.project([lat, lng], zoom), group.length, TOUCHING_PX)
      return group.map((pin, i) => {
        const at = ring[i]
        return at && single(pin, map.unproject([at.x, at.y], zoom))
      })
    }
    const high = group.filter(({ severity }) => severity === 'high').length
    const name = `${count(group.length, 'incident')} here${high > 0 ? `, ${String(high)} high danger` : ''}. Zoom in`
    return [
      <Marker
        key={`stack-${first.id}`}
        position={[lat, lng]}
        icon={stackIcon(group)}
        title={name}
        alt={name}
        eventHandlers={{
          click: () => {
            const bounds = L.latLngBounds(group.map(({ place }) => [place.lat, place.lng]))
            const fits = map.getBoundsZoom(bounds.pad(0.3))
            map.setView(bounds.getCenter(), Math.min(CLOSEST, Math.max(zoom + 2, fits)))
          },
        }}
      />,
      // The open incident is never hidden inside a stack.
      ...group.filter(({ id }) => id === selectedId).map((pin) => single(pin, pin.place)),
    ]
  })
}

function MapKey() {
  return (
    <details className="absolute bottom-2 left-2 z-[500] rounded-lg border border-line bg-panel/95 px-3 py-1 text-[13px]">
      <summary className="min-h-9 cursor-pointer py-1.5 font-semibold">What the marks mean</summary>
      <ul className="space-y-1.5 pb-1 pt-2">
        {(['high', 'medium', 'low'] as const).map((severity) => (
          <li key={severity} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              style={{ ...pinLook(severity), position: 'relative' }}
              className="h-[26px] w-[26px] rounded-lg"
            >
              {severity === 'high' && <HighMark />}
            </span>
            {DANGER[severity]}
          </li>
        ))}
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            style={{ ...pinLook('medium'), position: 'relative' }}
            className="h-[26px] w-[26px] rounded-lg"
          >
            <DoubtMark />
          </span>
          Place not sure
        </li>
        <li className="flex items-center gap-2">
          <PersonMark going={false} /> Responder, free
        </li>
        <li className="flex items-center gap-2">
          <PersonMark going /> Responder, on a call
        </li>
        <li className="flex items-center gap-2">
          <RoadMark road={{ state: 'closed', updatedAt: Infinity }} now={0} /> Closed road
        </li>
        <li className="flex items-center gap-2">
          <RoadMark road={{ state: 'trucks', updatedAt: Infinity }} now={0} /> Only trucks get
          through
        </li>
        <li className="flex items-center gap-2">
          <svg aria-hidden="true" width={26} height={22} className="mx-px">
            <line x1={5} y1={17} x2={24} y2={3} stroke={LINE} strokeWidth={2.5} />
            <circle cx={5} cy={17} r={4} fill={LINE} />
          </svg>
          The line leads to the closed road
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="mx-0.5 grid h-[22px] w-[22px] place-items-center rounded-md border-2 border-soft text-[12px] font-bold"
          >
            3
          </span>
          Several incidents
        </li>
      </ul>
    </details>
  )
}

const isPlaced = (pin: Pin): pin is Placed => pin.place !== undefined

export default function IncidentMap({
  pins,
  people = [],
  roads = [],
  selectedId,
  townId,
  onPick,
}: {
  pins: Pin[]
  people?: PersonPin[]
  roads?: ClosedRoad[]
  selectedId?: string | undefined
  townId?: string | undefined
  onPick?: (id: string) => void
}) {
  const placed = pins.filter(isPlaced)
  // The pictures carry the names too. Without a line only ours are left.
  const [drawn, setDrawn] = useState(false)
  return (
    <div className="relative h-full w-full">
      <MapContainer
        center={PROVINCE[0] ?? [14.1, 122.95]}
        zoom={11}
        className="h-full w-full"
        zoomControl
      >
        <Tiles onDrawn={setDrawn} />
        <Camera
          on={placed.find((pin) => pin.id === selectedId)?.place}
          all={placed.map((pin) => pin.place)}
          townId={townId}
        />
        {(drawn ? [] : TOWNS).map((town) => (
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
        <Pins pins={placed} selectedId={selectedId} onPick={onPick} />
        <RoadPins roads={roads} others={[...placed, ...people].map(({ place }) => place)} />
        {people.map((person) => (
          <Marker
            key={person.uid}
            position={[person.place.lat, person.place.lng]}
            icon={person.going ? PERSON.going : PERSON.free}
            zIndexOffset={-1000}
            title={person.name}
            alt={person.name}
          >
            <Tooltip direction="top" offset={[0, -12]}>
              {person.name}
            </Tooltip>
          </Marker>
        ))}
      </MapContainer>
      <MapKey />
    </div>
  )
}
