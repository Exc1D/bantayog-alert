import { MapContainer, TileLayer } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_TILES } from '@bantayog/shared-ui/map-tiles'
import { IncidentLayer } from './IncidentLayer'
import type { Report } from '../types'

interface Props {
  reports: Report[]
  selectedReportId: string | null
  onPinClick: (reportId: string) => void
}

// The light map with its colours turned around: water stays blue, land goes dark.
const DARK = '[filter:invert(1)_hue-rotate(180deg)_saturate(0.5)_brightness(0.85)_contrast(0.9)]'

const CENTER: [number, number] = [14.1, 122.9]
const ZOOM = 10

export function ProvincialMap({ reports, selectedReportId, onPinClick }: Props) {
  return (
    <div className="h-full w-full">
      <MapContainer center={CENTER} zoom={ZOOM} className="h-full w-full" zoomControl={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          {...MAP_TILES}
          className={DARK}
        />
        <IncidentLayer
          reports={reports}
          selectedReportId={selectedReportId}
          onPinClick={onPinClick}
        />
      </MapContainer>
    </div>
  )
}
