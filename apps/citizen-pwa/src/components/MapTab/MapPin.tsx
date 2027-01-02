import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import { CheckCircle2 } from 'lucide-react'
import { isOldRoadWord, type ClosedRoad } from '@bantayog/shared-validators'
import { ROAD_LOOK, useRoadWords } from '../ClosedRoads.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useNow } from '../../hooks/useNow.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import { isActiveIncident } from '../HomeTab/town-status.js'
import { isValidCoordinate } from './coordinates.js'
import { NO_NUDGE } from './nudge-pins.js'
import type { MyReport, PublicIncident } from './types.js'

const SIZE = 52
// The tip of the pin's tail, which marks the spot.
const TIP_Y = 58

/** One Leaflet marker whose face is ordinary React. */
function MapPin({
  map,
  lat,
  lng,
  label,
  isOnTop = false,
  nudge: [dx, dy] = NO_NUDGE,
  onTap,
  children,
}: {
  map: L.Map
  lat: number
  lng: number
  label: string
  isOnTop?: boolean
  /** Pixels to move aside for a pin on the same street. */
  nudge?: readonly [dx: number, dy: number] | undefined
  onTap: () => void
  children: ReactNode
}) {
  const [face] = useState(() => document.createElement('div'))
  const tapRef = useRef(onTap)
  useEffect(() => {
    tapRef.current = onTap
  }, [onTap])

  useEffect(() => {
    const marker = L.marker([lat, lng], {
      icon: L.divIcon({
        className: '',
        html: face,
        iconSize: [SIZE, TIP_Y],
        iconAnchor: [SIZE / 2 - dx, TIP_Y - dy],
      }),
      title: label,
      zIndexOffset: isOnTop ? 1000 : 0,
    })
    marker.on('click', () => {
      tapRef.current()
    })
    marker.addTo(map)
    return () => {
      marker.remove()
    }
  }, [map, face, lat, lng, label, isOnTop, dx, dy])

  return createPortal(children, face)
}

/** A hazard tile on a tail: the same colour and picture as everywhere else. */
function PinFace({
  reportType,
  isActive,
  isMine = false,
  isSelected,
}: {
  reportType: string
  isActive: boolean
  isMine?: boolean
  isSelected: boolean
}) {
  const hazard = getHazardTypePresentation(reportType)
  const color = isActive ? hazard.colorToken : '#5E6667'
  return (
    <span
      className={`relative block h-[58px] w-[52px] origin-bottom transition-transform duration-150 motion-reduce:transition-none ${
        isSelected ? 'scale-125' : isActive ? '' : 'scale-75'
      }`}
    >
      <svg viewBox="0 0 52 58" aria-hidden="true" className="absolute inset-0 h-full w-full">
        <path
          d="M17 2h18a14 14 0 0 1 14 14v17a14 14 0 0 1-14 14h-3l-6 9-6-9h-3A14 14 0 0 1 3 33V16A14 14 0 0 1 17 2Z"
          fill={color}
          stroke={isMine ? '#25292A' : '#fff'}
          strokeWidth="3"
        />
      </svg>
      <span className="absolute inset-x-0 top-[11px] flex justify-center text-white">
        <hazard.icon size={27} />
      </span>
      {isActive ? null : (
        // Leaflet lifts every svg on the map to z-index 200.
        <span className="absolute -right-1 -top-1 z-[201] flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-surface-900 text-white">
          <CheckCircle2 size={14} />
        </span>
      )}
    </span>
  )
}

/** Round, like the sign on the road. */
function RoadFace({
  road,
  isOld,
  isSelected,
}: {
  road: ClosedRoad
  isOld: boolean
  isSelected: boolean
}) {
  const { icon: Icon, colorToken } = ROAD_LOOK[road.state]
  return (
    <span
      className={`mx-auto mt-[18px] flex h-[40px] w-[40px] items-center justify-center rounded-full border-[3px] bg-white transition-transform duration-150 motion-reduce:transition-none ${isOld ? 'border-dashed' : ''} ${isSelected ? 'scale-125' : ''}`}
      style={{ borderColor: colorToken, color: colorToken }}
    >
      <Icon size={24} />
    </span>
  )
}

export function RoadPins({
  map,
  roads,
  selectedId,
  nudgeById,
  onTap,
}: {
  map: L.Map
  roads: ClosedRoad[]
  selectedId: string | null
  nudgeById: ReadonlyMap<string, readonly [number, number]>
  onTap: (road: ClosedRoad) => void
}) {
  const words = useRoadWords()
  const now = useNow()
  return roads.map((road) => (
    <MapPin
      key={road.id}
      map={map}
      lat={road.location.lat}
      lng={road.location.lng}
      label={`${road.name}. ${words(road)}`}
      isOnTop
      nudge={nudgeById.get(road.id)}
      onTap={() => {
        onTap(road)
      }}
    >
      <RoadFace road={road} isOld={isOldRoadWord(road, now)} isSelected={selectedId === road.id} />
    </MapPin>
  ))
}

export function IncidentPins({
  map,
  incidents,
  selectedId,
  nudgeById,
  onTap,
}: {
  map: L.Map
  incidents: PublicIncident[]
  selectedId: string | null
  nudgeById: ReadonlyMap<string, readonly [number, number]>
  onTap: (incident: PublicIncident) => void
}) {
  const { t } = useLanguage()
  return incidents.map((incident) => {
    // Old documents can lack a location, whatever the type says.
    const location = incident.publicLocation as { lat: number; lng: number } | null | undefined
    if (!location || !isValidCoordinate(location.lat, location.lng)) return null
    const isActive = isActiveIncident(incident)
    const hazard = t(getHazardTypePresentation(incident.reportType).labelKey)
    return (
      <MapPin
        key={incident.id}
        map={map}
        lat={location.lat}
        lng={location.lng}
        label={isActive ? hazard : `${hazard}, ${t('home.list.done')}`}
        isOnTop={isActive || selectedId === incident.id}
        nudge={nudgeById.get(incident.id)}
        onTap={() => {
          onTap(incident)
        }}
      >
        <PinFace
          reportType={incident.reportType}
          isActive={isActive}
          isSelected={selectedId === incident.id}
        />
      </MapPin>
    )
  })
}

export function MyReportPins({
  map,
  reports,
  selectedId,
  nudgeById,
  onTap,
}: {
  map: L.Map
  reports: MyReport[]
  selectedId: string | null
  nudgeById: ReadonlyMap<string, readonly [number, number]>
  onTap: (report: MyReport) => void
}) {
  const { t } = useLanguage()
  return reports.map((report) => {
    if (!isValidCoordinate(report.lat, report.lng)) return null
    return (
      <MapPin
        key={report.publicRef}
        map={map}
        lat={report.lat}
        lng={report.lng}
        label={t('map.detail.yourReport', {
          hazard: t(getHazardTypePresentation(report.reportType).labelKey),
        })}
        isOnTop
        nudge={nudgeById.get(report.publicRef)}
        onTap={() => {
          onTap(report)
        }}
      >
        <PinFace
          reportType={report.reportType}
          isActive={report.status !== 'resolved' && report.status !== 'closed'}
          isMine
          isSelected={selectedId === report.publicRef}
        />
      </MapPin>
    )
  })
}
