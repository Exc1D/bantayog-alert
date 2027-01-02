import { Link } from 'react-router-dom'
import { ChevronRight, CircleCheck, Siren } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useHomeTown } from '../../hooks/useHomeTown.js'
import { useNow } from '../../hooks/useNow.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useMunicipalityContact } from '../../hooks/useMunicipalityContact.js'
import { useShareLiveReports } from '../../hooks/useLiveReports.js'
import { usePublicIncidents } from '../../hooks/usePublicIncidents.js'
import { relativeTimeKey } from '../../lib/time-ago.js'
import { ClosedRoads, useIsRoadShut } from '../ClosedRoads.js'
import { RingOffer } from '../RingOffer.js'
import { PlacesToGo } from '../TownHelp.js'
import { MUNI_LABELS_SORTED, MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { earnedGifts } from './daily-questions.js'
import { DailyQuestionCard, useDailyQuestion } from './DailyQuestionCard.js'
import { useGoBag, type GoBag } from './go-bag.js'
import { GoBagCard } from './GoBagCard.js'
import { DoneThisWeek, HappeningNow } from './HappeningList.js'
import { useHomeData } from './HomeDataContext.js'
import { QuickReport } from './QuickReport.js'
import {
  earlierAlert,
  getTownStatus,
  hasSeriousTrouble,
  nearbyAlert,
  noAllClear,
  titleElsewhere,
  wayOut,
  type TownStatus,
  type WayOut,
} from './town-status.js'
import { TownStatusScene } from './TownStatusScene.js'
import { YourReportCard } from './YourReportCard.js'

// A week: long enough for a road still blocked since Monday, short enough
// that a calm day costs almost no database reads.
const INCIDENT_DAYS = 7

type IncidentResult = ReturnType<typeof usePublicIncidents>

const NOT_ASKED: IncidentResult = {
  incidents: [],
  isComplete: false,
  checkedAt: null,
  loading: false,
  error: null,
}

/** The town picked on this phone, or else where the person last reported from. */
function useWatchedTown(): string | undefined {
  const chosen = useHomeTown()
  const { reports } = useHomeData()
  if (chosen) return chosen
  const label = reports.find((report) => report.municipalityLabel?.trim())?.municipalityLabel
  return MUNI_LABELS_SORTED.find((town) => town.label === label?.trim())?.id
}

function EarlierAlertLink({
  alert,
  unsaid,
  now,
}: {
  alert: AlertDoc
  /** The order to leave that nobody has ended. */
  unsaid: AlertDoc | null
  now: number
}) {
  const { t } = useLanguage()
  const ago = relativeTimeKey(alert.publishedAt, now)
  const isOver = alert.overNote !== undefined
  const isUnsaid = alert === unsaid
  return (
    <Link
      to="/alerts"
      className={`flex min-h-14 items-center gap-3 rounded-2xl px-4 py-2 text-surface-900 no-underline ${
        isOver ? 'bg-surface-100' : 'bg-[#FFE9E3]'
      }`}
    >
      {isOver ? (
        <CircleCheck size={22} aria-hidden="true" className="shrink-0 text-surface-700" />
      ) : (
        <Siren size={22} aria-hidden="true" className="shrink-0 text-danger-600" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-[0.8125rem] text-surface-700">
          {t('home.now.earlierAlert', { time: t(ago.key, { count: ago.count }) })}
        </span>
        <span className={`block text-[0.9375rem] font-bold ${isUnsaid ? '' : 'truncate'}`}>
          {isOver ? t('home.now.earlierOver', { title: alert.title }) : null}
          {isUnsaid ? t('home.now.noAllClear', { title: titleElsewhere(alert) }) : null}
          {isOver || isUnsaid ? null : alert.title}
        </span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
    </Link>
  )
}

function liveCountOf(status: TownStatus): number {
  return status.kind === 'active' ? status.incidents.length : 0
}

function townLabel(townId = ''): string {
  return MUNICIPALITY_LABELS[townId] ?? ''
}

/** Nothing playful beside danger: no question, and the go-bag is a plain list again. */
function EverydayCards({
  bag,
  daily,
  isPlayful,
}: {
  bag: GoBag
  daily: ReturnType<typeof useDailyQuestion>
  isPlayful: boolean
}) {
  return (
    <>
      {/* On a calm day there is time to say yes to it. */}
      {isPlayful ? <RingOffer about="warnings" isQuiet /> : null}
      {isPlayful ? <DailyQuestionCard daily={daily} /> : null}
      <GoBagCard bag={bag} isEmergency={!isPlayful} />
    </>
  )
}

/** Told to leave, people need one thing before anything else: a place to go. */
function WhereToGo({
  townId,
  out,
  isFirst,
}: {
  townId: string | undefined
  out: WayOut | null
  isFirst: boolean
}) {
  // From the sea only a high place helps, and the top of the page says so already.
  if (Boolean(out) !== isFirst || out?.to === 'high_ground') return null
  const places = <PlacesToGo townId={townId} isEmergency />
  return isFirst ? <div className="px-4 pt-5">{places}</div> : places
}

/** Right under the place to go: nobody should be sent to a gym behind a closed bridge. */
function RoadsInEmergency({
  townId,
  isEmergency,
}: {
  townId: string | undefined
  isEmergency: boolean
}) {
  if (!isEmergency) return null
  return (
    <div className="px-4 pt-5 empty:hidden">
      <ClosedRoads townId={townId} />
    </div>
  )
}

function EmergencyCards({
  townId,
  out,
  bag,
}: {
  townId: string | undefined
  out: WayOut | null
  bag: GoBag
}) {
  return (
    <>
      <WhereToGo townId={townId} out={out} isFirst={false} />
      <GoBagCard bag={bag} isEmergency />
    </>
  )
}

/** What changed while the phone was in the pocket. */
function SinceLastTime({
  earlier,
  unsaid,
  reports,
  now,
}: {
  earlier: AlertDoc | null
  unsaid: AlertDoc | null
  reports: ReturnType<typeof useHomeData>['reports']
  now: number
}) {
  if (!earlier && reports.length === 0) return null
  return (
    <div className="grid grid-cols-1 gap-3 px-4 pt-4">
      {earlier ? <EarlierAlertLink alert={earlier} unsaid={unsaid} now={now} /> : null}
      <YourReportCard reports={reports} />
    </div>
  )
}

/** Without news the phone may be in the middle of the storm, and somebody may drive to a closed bridge. */
function useMayPlay(
  status: TownStatus,
  townId: string | undefined,
  warnings: { unsaid: AlertDoc | null; nearby: AlertDoc | null },
): boolean {
  const isRoadShut = useIsRoadShut(townId)
  const isWarned = warnings.unsaid !== null || warnings.nearby !== null
  return status.kind !== 'unknown' && !hasSeriousTrouble(status) && !isWarned && !isRoadShut
}

function HomeScreen({
  incidentResult,
  townId,
}: {
  incidentResult: IncidentResult
  townId: string | undefined
}) {
  const { language } = useLanguage()
  const now = useNow()
  const { alerts, alertsError, alertsLoading, reports, unreadAlertCount } = useHomeData()
  const contact = useMunicipalityContact(townId)
  const status = getTownStatus({
    alerts,
    alertsError,
    alertsLoading,
    incidents: incidentResult.incidents,
    incidentsComplete: incidentResult.isComplete,
    incidentsError: incidentResult.error,
    incidentsLoading: incidentResult.loading,
    now,
    townId,
  })
  useShareLiveReports(townId, liveCountOf(status))
  const bag = useGoBag()
  const daily = useDailyQuestion(now)
  const unsaid = noAllClear({ alerts, now, townId })
  const earlier = unsaid ?? earlierAlert(alerts, townId, now)
  const out = wayOut({ alerts, now, townId })
  const isEmergency = status.kind === 'alert' && status.isEmergency
  const nearby = nearbyAlert({ alerts, now, townId })
  const isPlayful = useMayPlay(status, townId, { unsaid, nearby })
  const place = townLabel(townId)

  return (
    <div data-testid="home-tab" lang={language} className="h-full overflow-y-auto bg-white">
      <div className="mx-auto w-full max-w-lg pb-12">
        <TownStatusScene
          now={now}
          checkedAt={incidentResult.checkedAt}
          packed={bag.packed}
          gifts={earnedGifts(daily.paws)}
          status={status}
          townId={townId}
          unreadAlertCount={unreadAlertCount}
          out={out}
        />
        <WhereToGo townId={townId} out={out} isFirst />
        <RoadsInEmergency townId={townId} isEmergency={isEmergency} />
        <SinceLastTime earlier={out ? null : earlier} unsaid={unsaid} reports={reports} now={now} />
        <QuickReport
          contact={contact}
          townId={townId}
          isEmergency={isEmergency}
          hasCallsAbove={out !== null}
        >
          <HappeningNow incidents={incidentResult.incidents} now={now} place={place} />
        </QuickReport>
        <div className="grid grid-cols-1 gap-5 px-4">
          {isEmergency ? (
            <EmergencyCards townId={townId} out={out} bag={bag} />
          ) : (
            <ClosedRoads townId={townId} />
          )}
          <DoneThisWeek incidents={incidentResult.incidents} now={now} place={place} />
          {isEmergency ? null : <EverydayCards bag={bag} daily={daily} isPlayful={isPlayful} />}
          {earlier && out ? <EarlierAlertLink alert={earlier} unsaid={unsaid} now={now} /> : null}
        </div>
      </div>
    </div>
  )
}

function HomeWithIncidents({ townId }: { townId: string }) {
  const incidentResult = usePublicIncidents(
    { municipality: MUNICIPALITY_LABELS[townId] ?? '' },
    INCIDENT_DAYS,
  )
  return <HomeScreen incidentResult={incidentResult} townId={townId} />
}

export function HomeTab() {
  const townId = useWatchedTown()
  // No town, no question: the database is not read until there is one to ask about.
  if (!townId) return <HomeScreen incidentResult={NOT_ASKED} townId={undefined} />
  return <HomeWithIncidents key={townId} townId={townId} />
}
