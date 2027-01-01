import { Link } from 'react-router-dom'
import { ChevronRight, Siren } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useHomeTown } from '../../hooks/useHomeTown.js'
import { useNow } from '../../hooks/useNow.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useMunicipalityContact } from '../../hooks/useMunicipalityContact.js'
import { useShareLiveReports } from '../../hooks/useLiveReports.js'
import { usePublicIncidents } from '../../hooks/usePublicIncidents.js'
import { relativeTimeKey } from '../../lib/time-ago.js'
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
  isEvacuation,
  nearbyAlert,
  type TownStatus,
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

function EarlierAlertLink({ alert, now }: { alert: AlertDoc; now: number }) {
  const { t } = useLanguage()
  const ago = relativeTimeKey(alert.publishedAt, now)
  return (
    <Link
      to="/alerts"
      className="flex min-h-14 items-center gap-3 rounded-2xl bg-[#FFE9E3] px-4 py-2 text-surface-900 no-underline"
    >
      <Siren size={22} aria-hidden="true" className="shrink-0 text-danger-600" />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.8125rem] text-surface-700">
          {t('home.now.earlierAlert', { time: t(ago.key, { count: ago.count }) })}
        </span>
        <span className="block truncate text-[0.9375rem] font-bold">{alert.title}</span>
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
      {isPlayful ? <DailyQuestionCard daily={daily} /> : null}
      <GoBagCard bag={bag} isEmergency={!isPlayful} />
    </>
  )
}

const mustLeave = (status: TownStatus) => status.kind === 'alert' && isEvacuation(status.alert)

/** Told to leave, people need one thing before anything else: a place to go. */
function LeaveFirst({ status, townId }: { status: TownStatus; townId: string | undefined }) {
  if (!mustLeave(status)) return null
  return (
    <div className="px-4 pt-5">
      <PlacesToGo townId={townId} isEmergency atFirst={1} />
    </div>
  )
}

function EmergencyCards({
  status,
  townId,
  bag,
}: {
  status: TownStatus
  townId: string | undefined
  bag: GoBag
}) {
  return (
    <>
      {mustLeave(status) ? null : <PlacesToGo townId={townId} isEmergency />}
      <GoBagCard bag={bag} isEmergency />
    </>
  )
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
  const earlier = earlierAlert(alerts, townId, now)
  const isEmergency = status.kind === 'alert' && status.isEmergency
  const isPlayful = !hasSeriousTrouble(status) && nearbyAlert({ alerts, now, townId }) === null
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
        />
        {earlier || reports.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 px-4 pt-4">
            {earlier ? <EarlierAlertLink alert={earlier} now={now} /> : null}
            <YourReportCard reports={reports} />
          </div>
        ) : null}
        <LeaveFirst status={status} townId={townId} />
        <QuickReport contact={contact} townId={townId} isEmergency={isEmergency}>
          <HappeningNow incidents={incidentResult.incidents} now={now} place={place} />
        </QuickReport>
        <div className="grid grid-cols-1 gap-5 px-4">
          {isEmergency ? <EmergencyCards status={status} townId={townId} bag={bag} /> : null}
          <DoneThisWeek incidents={incidentResult.incidents} now={now} place={place} />
          {isEmergency ? null : <EverydayCards bag={bag} daily={daily} isPlayful={isPlayful} />}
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
