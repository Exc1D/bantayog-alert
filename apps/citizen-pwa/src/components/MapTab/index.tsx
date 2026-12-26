import 'leaflet/dist/leaflet.css'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import type { Map as LeafletMap } from 'leaflet'
import { useSearchParams } from 'react-router-dom'
import { Crosshair } from 'lucide-react'
import { useAlerts } from '../../hooks/useAlerts.js'
import { useHomeTown } from '../../hooks/useHomeTown.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { usePageTitle } from '../../hooks/usePageTitle.js'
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
import { isValidCoordinate } from './coordinates.js'
import { showPin, showTown, useLeafletMap } from './useLeafletMap.js'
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

type PinId = Exclude<SelectedPin, null>

interface PinOnMap {
  id: PinId
  spot: [lat: number, lng: number]
  open: OpenPin
}

function spotOf({ publicLocation }: PublicIncident): PinOnMap['spot'] {
  // Old documents can lack a location, whatever the type says.
  const location = publicLocation as PublicIncident['publicLocation'] | null | undefined
  return [location?.lat ?? NaN, location?.lng ?? NaN]
}

/** Every pin in the order the card walks through them: what is happening now first. */
function listPins(incidents: PublicIncident[], reports: MyReport[]): PinOnMap[] {
  const sorted = [...incidents].sort(
    (a, b) =>
      Number(isActiveIncident(b)) - Number(isActiveIncident(a)) || b.submittedAt - a.submittedAt,
  )
  const pins = [
    ...reports.map(
      (report): PinOnMap => ({
        id: { type: 'myReport', id: report.publicRef },
        spot: [report.lat, report.lng],
        open: { report },
      }),
    ),
    ...sorted.map(
      (incident): PinOnMap => ({
        id: { type: 'incident', id: incident.id },
        spot: spotOf(incident),
        open: { incident },
      }),
    ),
  ]
  return pins.filter(({ spot }) => isValidCoordinate(...spot))
}

/** OpenStreetMap asks to be named on every map. */
function MapCredit() {
  return (
    <a
      href="https://www.openstreetmap.org/copyright"
      target="_blank"
      rel="noopener noreferrer"
      className="pointer-events-auto mb-2 inline-block rounded-full bg-white/90 px-2.5 py-1 text-[0.6875rem] leading-none text-surface-900 no-underline"
    >
      © OpenStreetMap contributors
    </a>
  )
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

/** Pins are small and close together: this walks through them without aiming. */
function NextPinButton({
  position,
  count,
  onTap,
}: {
  position: number
  count: number
  onTap: () => void
}) {
  const { t } = useLanguage()
  // Position 0: a pin from another town, which is not on this walk.
  if (count < 2 || position === 0) return null
  return (
    <button type="button" onClick={onTap} className="btn btn--secondary btn--full mt-3">
      {t('map.next', { position, count })}
    </button>
  )
}

function PinCard({
  pin,
  next,
  onClose,
  onWithdraw,
}: {
  pin: OpenPin
  next: ReactNode
  onClose: () => void
  onWithdraw: (report: MyReport) => void
}) {
  if ('incident' in pin) {
    return <IncidentCard incident={pin.incident} next={next} onClose={onClose} />
  }
  const { report } = pin
  return (
    <MyReportCard
      report={report}
      next={next}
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
  pins: PinOnMap[]
  isLoading: boolean
  summary: Pick<
    ComponentProps<typeof TownBubble>,
    'status' | 'now' | 'place' | 'checkedAt' | 'hasDonePins'
  >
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
    pins: listPins(
      incidents,
      reports.filter(({ municipalityLabel }) => !town || municipalityLabel === town),
    ),
    isLoading: nearby.loading,
    summary: {
      status,
      now,
      place: town || t('town.province'),
      checkedAt: nearby.checkedAt,
      hasDonePins: incidents.some((incident) => !isActiveIncident(incident)),
    },
  }
}

/** Keeps the chosen town, with all its pins, in view. */
function useTownView(
  map: LeafletMap | null,
  townId: string,
  pins: readonly PinOnMap[],
  isLoading: boolean,
): { fitTown: () => void; moveTo: (pin: PinOnMap) => void } {
  const canGlide = !useReducedMotion()
  const hasShownTown = useRef(false)

  function fitTown(): void {
    if (!map) return
    const spots = isLoading ? [] : pins.map(({ spot }) => spot)
    // The first view appears in place; later moves glide.
    showTown(map, townId, spots, hasShownTown.current && canGlide)
    hasShownTown.current = true
  }

  useEffect(() => {
    fitTown()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new pin must not move the map under a finger
  }, [map, townId, isLoading])

  return {
    fitTown,
    moveTo: ({ spot }) => {
      if (map) showPin(map, spot, canGlide)
    },
  }
}

export function MapTab() {
  const { language, t } = useLanguage()
  usePageTitle(t('shell.tab.map'))
  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const [townId, setTownId] = useMapTown()
  const [selected, setSelected] = useState<SelectedPin>(null)
  const withdrawal = useWithdrawReport()
  const closeCard = useCallback(() => {
    setSelected(null)
  }, [])
  const map = useLeafletMap(mapElementRef, closeCard)

  const { incidents, reports, pins, isLoading, summary } = useTownReports(townId)
  const { fitTown, moveTo } = useTownView(map, townId, pins, isLoading)

  function openPinAt(index: number): void {
    const pin = pins[index]
    if (!pin) return
    setSelected(pin.id)
    moveTo(pin)
  }

  const openPin = findPin(selected, incidents, reports)
  const position = pins.findIndex(({ id }) => id.id === selected?.id)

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
          onChange={(nextTownId) => {
            setTownId(nextTownId)
            setSelected(null)
          }}
          label={t('map.filter.byMunicipality')}
          allLabel={t('town.all')}
        />
        <button
          type="button"
          onClick={() => {
            setSelected(null)
            fitTown()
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
            <>
              <MapCredit />
              <PinCard
                pin={openPin}
                next={
                  <NextPinButton
                    position={position + 1}
                    count={pins.length}
                    onTap={() => {
                      openPinAt((position + 1) % pins.length)
                    }}
                  />
                }
                onClose={closeCard}
                onWithdraw={withdrawal.ask}
              />
            </>
          ) : (
            <TownBubble
              {...summary}
              pinCount={pins.length}
              onShowPins={() => {
                openPinAt(0)
              }}
              credit={<MapCredit />}
            />
          )}
        </div>
      </div>

      <DeleteSheet withdrawal={withdrawal} />
    </div>
  )
}
