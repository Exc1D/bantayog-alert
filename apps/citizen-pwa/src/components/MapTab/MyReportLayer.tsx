import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { Map as LeafletMap } from 'leaflet'
import type { MyReport } from './types.js'
import { getSeverityStyle } from '../../utils/useSeverityStyle.js'
import { useLanguage } from '../../hooks/useLanguage.js'

interface Props {
  map: LeafletMap | null
  reports: MyReport[]
  onPinTap: (report: MyReport) => void
}

function isValidCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  )
}

// queuedLabel is our own message text, never user input, so it is safe in HTML.
function makeIcon(color: string, queuedLabel: string | null): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `
      <div style="position:relative;width:44px;height:44px;display:grid;place-items:center;cursor:pointer;">
        <div style="width:18px;height:18px;border-radius:50%;border:3px solid ${color};background:transparent;${queuedLabel ? '' : 'animation:ringPulse 2s ease-in-out infinite;'}"></div>
        ${
          queuedLabel
            ? `<div style="position:absolute;top:-14px;left:50%;transform:translateX(-50%);font-size:9px;white-space:nowrap;color:#64748b;letter-spacing:0.03em;">${queuedLabel}</div>`
            : ''
        }
      </div>
      `,
  })
}

export function MyReportLayer({ map, reports, onPinTap }: Props) {
  const { language, t } = useLanguage()
  const layerRef = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    return () => {
      const layer = layerRef.current
      if (layer && 'remove' in layer && typeof layer.remove === 'function') {
        layer.remove()
      }
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!map) return
    if (!layerRef.current) {
      layerRef.current = L.layerGroup().addTo(map)
    } else if (!map.hasLayer(layerRef.current)) {
      layerRef.current.addTo(map)
    }
    const layer = layerRef.current
    layer.clearLayers()

    for (const report of reports) {
      const lat = report.lat
      const lng = report.lng
      if (!isValidCoordinate(lat, lng)) {
        console.warn(
          'Skipping report with invalid coordinates',
          report.publicRef,
          report.lat,
          report.lng,
        )
        continue
      }
      const marker = L.marker([lat, lng], {
        icon: makeIcon(
          getSeverityStyle(report.severity).dotHex,
          report.status === 'queued' ? t('map.queuedPin') : null,
        ),
      })
      marker.on('click', () => {
        onPinTap(report)
      })
      layer.addLayer(marker)
    }

    return () => {
      layerRef.current?.clearLayers()
    }
    // language: redraw the pins when it changes (t itself is stable).
  }, [map, reports, onPinTap, language, t])

  return null
}
