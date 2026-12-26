import 'leaflet/dist/leaflet.css'
import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import type { Map as LeafletMap } from 'leaflet'
import { useSearchParams } from 'react-router-dom'
import { Crosshair } from 'lucide-react'
import { useAlerts } from '../../hooks/useAlerts.js'
import { useHomeTown } from '../../hooks/useHomeTown.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useMyActiveReports } from '../../hooks/useMyActiveReports.js'
import { useNow } from '../../hooks/useNow.js'
import { usePublicIncidents } from '../../hooks/usePublicIncidents.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { useWithdrawReport } from '../../hooks/useWithdrawReport.js'
import { DeleteSheet } from '../DeleteSheet.js'
import { getTownStatus, isActiveIncident } from '../HomeTab/town-status.js'
import { MUNI_LABELS_SORTED, MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { TownSelect } from '../TownSelect.js'
import { IncidentPins, MyReportPins } from './MapPin.js'
import { IncidentCard, MyReportCard } from './PinCard.js'
import type { MyReport, PublicIncident } from './types.js'
import { TownBubble } from './TownBubble.js'
import { showTown, useLeafletMap } from './useLeafletMap.js'
import { canWithdraw } from './withdrawable.js'

type SelectedPin = { type: 'incident' | 'myReport'; id: string } | null

type OpenPin = { incident: PublicIncident } | { report: MyReport }

/** The tapped pin, unless it has left the map since. */
function findPin(
  selected: SelectedPin,
  incidents: PublicIncident[],
  reports: MyReport[],
): OpenPin | null {
  if (selected?.type === 'incident') {
    const incident = incidents.find(({ id }) => id === selected.id)
    return incident ? { incident } : null
  }
  const report = reports.find(({ publicRef }) => publicRef === selected?.id)
  return report ? { report } : null
}

function Pins({
  map,
  incidents,
  reports,
  selected,
  onSelect,
}: {
  map: LeafletMap
  incidents: PublicIncident[]
  reports: MyReport[]
  selected: SelectedPin
  onSelect: (pin: SelectedPin) => void
}) {
  const selectedId = selected?.id ?? null
  return (
    <>
      <IncidentPins
        map={map}
        incidents={incidents}
        selectedId={selectedId}
        onTap={({ id }) => {
          onSelect({ type: 'incident', id })
        }}
      />
      <MyReportPins
        map={map}
        reports={reports}
        selectedId={selectedId}
        onTap={({ publicRef }) => {
          onSelect({ type: 'myReport', id: publicRef })
        }}
      />
    </>
  )
}

function PinCard({
  pin,
  onClose,
  onWithdraw,
}: {
  pin: OpenPin
  onClose: () => void
  onWithdraw: (report: MyReport) => void
}) {
  if ('incident' in pin) return <IncidentCard incident={pin.incident} onClose={onClose} />
  const { report } = pin
  return (
    <MyReportCard
      report={report}
      onClose={onClose}
      onWithdraw={
        canWithdraw(report)
          ? () => {
              onWithdraw(report)
            }
          : null
      }
    />
  )
}

/** The town in the link that opened the map, or else the one this phone watches. */
function useMapTown(): [string, (townId: string) => void] {
  const [searchParams] = useSearchParams()
  const homeTown = useHomeTown()
  const linkedLabel = searchParams.get('municipality')?.trim()
  const linkedTown = MUNI_LABELS_SORTED.find(({ label }) => label === linkedLabel)?.id
  const [picked, setPicked] = useState<string | null>(null)
  return [picked ?? linkedTown ?? homeTown ?? '', setPicked]
}

/** Every pin for the chosen town, and what Bantay says about them. */
function useTownReports(townId: string): {
  incidents: PublicIncident[]
  reports: MyReport[]
  summary: ComponentProps<typeof TownBubble>
} {
  const { t } = useLanguage()
  const now = useNow()
  const town = MUNICIPALITY_LABELS[townId] ?? ''
  const nearby = usePublicIncidents({ municipality: town })
  const { reports } = useMyActiveReports()
  const { alerts, error: alertsError, loading: alertsLoading } = useAlerts()

  // My own report has its own pin; do not draw it twice.
  const myIds = new Set(reports.map((report) => report.id))
  const incidents = nearby.incidents.filter(({ id }) => !myIds.has(id))
  const status = getTownStatus({
    alerts,
    alertsError,
    alertsLoading,
    incidents: nearby.incidents,
    incidentsComplete: nearby.isComplete,
    incidentsError: nearby.error,
    incidentsLoading: nearby.loading,
    now,
    townId: townId || undefined,
    isEveryTown: townId === '',
  })
  return {
    incidents,
    reports,
    summary: {
      status,
      now,
      place: town || t('town.province'),
      checkedAt: nearby.checkedAt,
      hasDonePins: incidents.some((incident) => !isActiveIncident(incident)),
    },
  }
}

export function MapTab() {
  const { language, t } = useLanguage()
  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const prefersReducedMotion = useReducedMotion()
  const [townId, setTownId] = useMapTown()
  const [selected, setSelected] = useState<SelectedPin>(null)
  const withdrawal = useWithdrawReport()
  const closeCard = useCallback(() => {
    setSelected(null)
  }, [])
  const map = useLeafletMap(mapElementRef, closeCard)

  const { incidents, reports, summary } = useTownReports(townId)

  useEffect(() => {
    // The first view appears in place; later moves glide.
    if (map) showTown(map, townId, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- townId moves are handled on change
  }, [map])

  const goTo = (nextTownId: string): void => {
    setTownId(nextTownId)
    setSelected(null)
    if (map) showTown(map, nextTownId, !prefersReducedMotion)
  }

  const openPin = findPin(selected, incidents, reports)

  return (
    <div lang={language} className="absolute inset-0 isolate">
      <div ref={mapElementRef} className="h-full w-full" />
      {map ? (
        <Pins
          map={map}
          incidents={incidents}
          reports={reports}
          selected={selected}
          onSelect={setSelected}
        />
      ) : null}

      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-[800] flex items-start px-4 [&>*]:pointer-events-auto [&>*]:shadow-lg"
        style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
      >
        <TownSelect
          townId={townId}
          onChange={goTo}
          label={t('map.filter.byMunicipality')}
          allLabel={t('town.all')}
        />
        <button
          type="button"
          onClick={() => {
            goTo(townId)
          }}
          aria-label={t('map.recenter')}
          className="ml-2 flex h-11 w-11 items-center justify-center rounded-full border-0 bg-white text-surface-900"
        >
          <Crosshair size={22} aria-hidden="true" />
        </button>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[1001] mx-auto max-w-lg px-3">
        <div className="[&_section]:pointer-events-auto">
          {openPin ? (
            <PinCard pin={openPin} onClose={closeCard} onWithdraw={withdrawal.ask} />
          ) : (
            <TownBubble {...summary} />
          )}
        </div>
      </div>

      <DeleteSheet withdrawal={withdrawal} />
    </div>
  )
}
