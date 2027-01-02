import 'leaflet/dist/leaflet.css'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react'
import type { Map as LeafletMap } from 'leaflet'
import { useSearchParams } from 'react-router-dom'
import { Crosshair, List, Map as MapIcon } from 'lucide-react'
import type { ClosedRoad } from '@bantayog/shared-validators'
import { useAlerts } from '../../hooks/useAlerts.js'
import { useHomeTown } from '../../hooks/useHomeTown.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { usePageTitle } from '../../hooks/usePageTitle.js'
import { useMyActiveReports } from '../../hooks/useMyActiveReports.js'
import { useNow } from '../../hooks/useNow.js'
import { usePublicIncidents } from '../../hooks/usePublicIncidents.js'
import { useReducedMotion } from '../../hooks/useReducedMotion.js'
import { useWithdrawReport } from '../../hooks/useWithdrawReport.js'
import { ClosedRoads, useClosedRoads } from '../ClosedRoads.js'
import { DeleteSheet } from '../DeleteSheet.js'
import { DoneThisWeek, HappeningNow, byNews } from '../HomeTab/HappeningList.js'
import { getTownStatus, isActiveIncident } from '../HomeTab/town-status.js'
import { MUNI_LABELS_SORTED, MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { TownSelect } from '../TownSelect.js'
import { IncidentPins, MyReportPins, RoadPins } from './MapPin.js'
import { IncidentCard, MyReportCard, RoadCard } from './PinCard.js'
import type { MyReport, PublicIncident } from './types.js'
import { TownBubble } from './TownBubble.js'
import { isValidCoordinate } from './coordinates.js'
import { NO_NUDGE, nudgePins } from './nudge-pins.js'
import { centerPin, showTown, useLeafletMap, useZoom } from './useLeafletMap.js'
import { canWithdraw } from './withdrawable.js'

type SelectedPin = { type: 'incident' | 'myReport' | 'road'; id: string } | null

const linkedPin = (id: string | null): SelectedPin => (id ? { type: 'incident', id } : null)

type OpenPin = { incident: PublicIncident } | { report: MyReport } | { road: ClosedRoad }

/** The tapped pin, unless it has left the map since. */
function findPin(
  selected: SelectedPin,
  incidents: PublicIncident[],
  reports: MyReport[],
  roads: ClosedRoad[],
): OpenPin | null {
  if (selected?.type === 'incident') {
    const incident = incidents.find(({ id }) => id === selected.id)
    if (incident) return { incident }
    // A link from Home can point at my own report, which has its own pin, or at a closed road.
    const mine = reports.find(({ id }) => id === selected.id)
    if (mine) return { report: mine }
  }
  const road = roads.find(({ id }) => id === selected?.id)
  if (road) return { road }
  const report = reports.find(({ publicRef }) => publicRef === selected?.id)
  return report ? { report } : null
}

type PinId = Exclude<SelectedPin, null>

interface PinOnMap {
  id: PinId
  spot: [lat: number, lng: number]
  open: OpenPin
}

function keyOf(open: OpenPin): string {
  if ('road' in open) return open.road.id
  return 'incident' in open ? open.incident.id : open.report.publicRef
}

/** The open pin and its place in the walk through them; -1 when it is not on it. */
function whereIs(
  selected: SelectedPin,
  incidents: PublicIncident[],
  reports: MyReport[],
  pins: readonly PinOnMap[],
  roads: ClosedRoad[],
): { openPin: OpenPin | null; openId: string | null; position: number } {
  const openPin = findPin(selected, incidents, reports, roads)
  const openId = openPin && keyOf(openPin)
  return { openPin, openId, position: pins.findIndex(({ open }) => keyOf(open) === openId) }
}

function spotFor(open: OpenPin): PinOnMap['spot'] {
  if ('road' in open) return [open.road.location.lat, open.road.location.lng]
  if ('report' in open) return [open.report.lat, open.report.lng]
  // Old documents can lack a location, whatever the type says.
  const location = open.incident.publicLocation as { lat: number; lng: number } | null | undefined
  return [location?.lat ?? NaN, location?.lng ?? NaN]
}

/** Every pin in the order the card walks through them: what is happening now first. */
function listPins(incidents: PublicIncident[], reports: MyReport[]): PinOnMap[] {
  const sorted = [...incidents].sort(byNews)
  const pins = [
    ...reports.map(
      (report): PinOnMap => ({
        id: { type: 'myReport', id: report.publicRef },
        spot: spotFor({ report }),
        open: { report },
      }),
    ),
    ...sorted.map(
      (incident): PinOnMap => ({
        id: { type: 'incident', id: incident.id },
        spot: spotFor({ incident }),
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
      className="pointer-events-auto mb-2 inline-block rounded-full bg-white/90 px-2.5 py-1 text-[min(0.6875rem,3.2vw)] leading-none text-surface-900 no-underline"
    >
      © OpenStreetMap contributors
    </a>
  )
}

function Pins({
  map,
  incidents,
  reports,
  roads,
  selectedId,
  onSelect,
}: {
  map: LeafletMap
  incidents: PublicIncident[]
  reports: MyReport[]
  roads: ClosedRoad[]
  selectedId: string | null
  onSelect: (pin: SelectedPin) => void
}) {
  // Two reports from one street would cover each other: nudge the later one aside.
  const zoom = useZoom(map)
  const pins = [
    ...listPins(incidents, reports).map(({ spot, open }) => ({ spot, key: keyOf(open) })),
    ...roads.map((road) => ({ spot: spotFor({ road }), key: road.id })),
  ]
  const nudges = nudgePins(
    pins.map(({ spot }) => {
      const { x, y } = map.project(spot, zoom)
      return [x, y]
    }),
  )
  const nudgeById = new Map(pins.map(({ key }, index) => [key, nudges[index] ?? NO_NUDGE]))
  return (
    <>
      <IncidentPins
        map={map}
        incidents={incidents}
        nudgeById={nudgeById}
        selectedId={selectedId}
        onTap={({ id }) => {
          onSelect({ type: 'incident', id })
        }}
      />
      <MyReportPins
        map={map}
        reports={reports}
        nudgeById={nudgeById}
        selectedId={selectedId}
        onTap={({ publicRef }) => {
          onSelect({ type: 'myReport', id: publicRef })
        }}
      />
      <RoadPins
        map={map}
        roads={roads}
        nudgeById={nudgeById}
        selectedId={selectedId}
        onTap={({ id }) => {
          onSelect({ type: 'road', id })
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
    <button type="button" onClick={onTap} className="btn btn--primary btn--full mt-3">
      {position === count ? t('map.first') : t('map.next', { position, count })}
    </button>
  )
}

function PinCard({
  pin,
  place,
  next,
  onClose,
  onWithdraw,
}: {
  pin: OpenPin
  place: string
  next: ReactNode
  onClose: () => void
  onWithdraw: (report: MyReport) => void
}) {
  if ('road' in pin) return <RoadCard road={pin.road} place={place} onClose={onClose} />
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
  openPin: OpenPin | null,
  cardRef: RefObject<HTMLDivElement | null>,
): () => void {
  const canGlide = !useReducedMotion()
  const hasShownTown = useRef(false)

  function fitTown(): void {
    if (!map) return
    const spots = isLoading ? [] : pins.map(({ spot }) => spot)
    // The first view appears in place; later moves glide.
    showTown(map, townId, spots, hasShownTown.current && canGlide && !openPin)
    hasShownTown.current = true
  }

  useEffect(() => {
    fitTown()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new pin must not move the map under a finger
  }, [map, townId, isLoading])

  const openId = openPin && keyOf(openPin)
  useEffect(() => {
    if (!map || !openPin) return
    const spot = spotFor(openPin)
    if (!isValidCoordinate(...spot)) return
    centerPin(map, spot, cardRef.current?.offsetHeight ?? 0, canGlide)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened pin, not on every refresh of it
  }, [map, openId, isLoading])

  return fitTown
}

/** The same pins as rows, for anyone who would rather read than aim. */
function PinList({
  incidents,
  townId,
  now,
  place,
}: {
  incidents: PublicIncident[]
  townId: string
  now: number
  place: string
}) {
  const { t } = useLanguage()
  return (
    <div
      data-testid="map-list"
      className="absolute inset-0 z-[700] grid grid-cols-1 content-start gap-6 overflow-y-auto bg-white px-4 pb-8 pt-20 large:pt-52"
    >
      {incidents.length > 0 ? null : (
        <p className="m-0 text-base text-surface-900">{t('map.noPins')}</p>
      )}
      <HappeningNow incidents={incidents} now={now} place={place} isWhole />
      <ClosedRoads townId={townId} />
      <DoneThisWeek incidents={incidents} now={now} place={place} isWhole />
    </div>
  )
}

function TopBar({
  townId,
  onTown,
  isList,
  onToggleList,
  onRecenter,
}: {
  townId: string
  onTown: (townId: string) => void
  isList: boolean
  onToggleList: () => void
  onRecenter: () => void
}) {
  const { t } = useLanguage()
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-[800] flex items-start gap-2 px-4 large:flex-wrap large:[&>label]:w-full [&>*]:pointer-events-auto [&>*]:shadow-lg"
      style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
    >
      <TownSelect
        townId={townId}
        onChange={onTown}
        label={t('map.filter.byMunicipality')}
        allLabel={t('town.all')}
      />
      <button
        type="button"
        aria-pressed={isList}
        onClick={onToggleList}
        className="ml-auto flex min-h-11 shrink-0 items-center gap-2 rounded-full border-0 bg-white px-4 narrow:px-3 text-base font-bold text-surface-900"
      >
        {isList ? <MapIcon size={20} aria-hidden="true" /> : <List size={20} aria-hidden="true" />}
        <span className="large:sr-only narrow:sr-only">
          {t(isList ? 'shell.tab.map' : 'map.list')}
        </span>
      </button>
      <button
        type="button"
        onClick={onRecenter}
        aria-label={t('map.recenter')}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-white text-surface-900"
      >
        <Crosshair size={22} aria-hidden="true" />
      </button>
    </div>
  )
}

/** The open pin, or what Bantay says about the town. */
function BottomCard({
  openPin,
  position,
  pins,
  roadCount,
  summary,
  onOpen,
  onClose,
  onWithdraw,
}: {
  openPin: OpenPin | null
  position: number
  pins: readonly PinOnMap[]
  roadCount: number
  summary: ReturnType<typeof useTownReports>['summary']
  onOpen: (index: number) => void
  onClose: () => void
  onWithdraw: (report: MyReport) => void
}) {
  if (!openPin) {
    return (
      <TownBubble
        {...summary}
        pinCount={pins.length}
        roadCount={roadCount}
        onShowPins={() => {
          onOpen(0)
        }}
        credit={<MapCredit />}
      />
    )
  }
  return (
    <>
      <MapCredit />
      <PinCard
        pin={openPin}
        place={summary.place}
        next={
          <NextPinButton
            position={position + 1}
            count={pins.length}
            onTap={() => {
              onOpen((position + 1) % pins.length)
            }}
          />
        }
        onClose={onClose}
        onWithdraw={onWithdraw}
      />
    </>
  )
}

/** A new link opens its own pin, wherever the map was before. */
export function MapTab() {
  const [searchParams] = useSearchParams()
  return <MapScreen key={searchParams.toString()} linkedPinId={searchParams.get('pin')} />
}

function MapScreen({ linkedPinId }: { linkedPinId: string | null }) {
  const { language, t } = useLanguage()
  usePageTitle(t('shell.tab.map'))
  const mapElementRef = useRef<HTMLDivElement | null>(null)
  const [townId, setTownId] = useMapTown()
  const [selected, setSelected] = useState(() => linkedPin(linkedPinId))
  const [isList, setIsList] = useState(false)
  const withdrawal = useWithdrawReport()
  const closeCard = useCallback(() => {
    setSelected(null)
  }, [])
  const map = useLeafletMap(mapElementRef, closeCard)

  const { incidents, reports, pins, isLoading, summary } = useTownReports(townId)
  const roads = useClosedRoads(townId)
  const { openPin, openId, position } = whereIs(selected, incidents, reports, pins, roads)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const fitTown = useTownView(map, townId, pins, isLoading, openPin, cardRef)

  function openPinAt(index: number): void {
    setSelected(pins[index]?.id ?? null)
  }

  return (
    <div lang={language} className="absolute inset-0 isolate">
      <div ref={mapElementRef} className="h-full w-full" />
      {map ? (
        <Pins
          map={map}
          incidents={incidents}
          reports={reports}
          roads={roads}
          selectedId={openId}
          onSelect={setSelected}
        />
      ) : null}
      <TopBar
        townId={townId}
        onTown={(nextTownId) => {
          setTownId(nextTownId)
          setSelected(null)
        }}
        isList={isList}
        onToggleList={() => {
          setSelected(null)
          setIsList(!isList)
        }}
        onRecenter={() => {
          setSelected(null)
          setIsList(false)
          fitTown()
        }}
      />
      {isList ? (
        <PinList incidents={incidents} townId={townId} now={summary.now} place={summary.place} />
      ) : null}

      <div
        hidden={isList}
        className="pointer-events-none absolute inset-x-0 bottom-3 z-[1001] mx-auto max-w-lg px-3"
      >
        <div ref={cardRef} className="[&_section]:pointer-events-auto">
          <BottomCard
            openPin={openPin}
            position={position}
            pins={pins}
            roadCount={roads.length}
            summary={summary}
            onOpen={openPinAt}
            onClose={closeCard}
            onWithdraw={withdrawal.ask}
          />
        </div>
      </div>

      <DeleteSheet withdrawal={withdrawal} />
    </div>
  )
}
