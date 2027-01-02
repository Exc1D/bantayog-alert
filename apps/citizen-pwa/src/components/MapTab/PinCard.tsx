import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { MapPin, ShieldCheck, X, type LucideIcon } from 'lucide-react'
import { isOldRoadWord, type ClosedRoad } from '@bantayog/shared-validators'
import { ROAD_LOOK, useRoadWords } from '../ClosedRoads.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useNow } from '../../hooks/useNow.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import { placeName } from '../../utils/place-name.js'
import { statusMeta } from '../../utils/incident-meta.js'
import {
  getHazardTypePresentation,
  getOperationalStagePresentation,
  getSeverityPresentation,
  type StatusIcon,
} from '../../utils/status-registry.js'
import { buildTrackingTimeline } from '../../utils/tracking-timeline.js'
import { isActiveIncident } from '../HomeTab/town-status.js'
import type { MyReport, PublicIncident } from './types.js'

const BUTTON_CLASS =
  'chunky flex min-h-[52px] items-center justify-center rounded-2xl px-4 pb-1 text-center text-base font-bold leading-tight no-underline'

/** Everything about one pin in one card, so a tap on the map is enough. */
function CardShell({
  look,
  isOld = false,
  title,
  place,
  time,
  onClose,
  children,
}: {
  look: { icon: StatusIcon | LucideIcon; colorToken: string }
  /** Nobody said for long if it still holds: dashed, as on the map. */
  isOld?: boolean
  title: string
  place: string
  time: string
  onClose: () => void
  children: ReactNode
}) {
  const { language, t } = useLanguage()
  return (
    <section
      aria-label={title}
      lang={language}
      className="relative max-h-[60dvh] overflow-y-auto rounded-[26px] bg-white p-4 text-surface-900 shadow-lg"
    >
      <button
        type="button"
        aria-label={t('common.close')}
        onClick={onClose}
        className="sticky top-0 z-10 float-right -mr-1.5 -mt-1.5 flex h-11 w-11 items-center justify-center rounded-full border-0 bg-surface-100 text-surface-900"
      >
        <X size={20} aria-hidden="true" />
      </button>
      <div className="flex items-start gap-3">
        <span
          className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] large:hidden ${isOld ? 'border-[3px] border-dashed bg-white' : 'text-white'}`}
          style={
            isOld
              ? { borderColor: look.colorToken, color: look.colorToken }
              : { backgroundColor: look.colorToken }
          }
        >
          <look.icon size={30} />
        </span>
        <div className="min-w-0 break-words">
          <h2 className="m-0 font-display text-[1.375rem] font-extrabold leading-tight">{title}</h2>
          <p className="m-0 mt-0.5 flex items-start gap-1 text-[0.9375rem] font-semibold leading-snug">
            <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            {place}
          </p>
          <p className="m-0 text-sm text-surface-700">{time}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

function agoText(at: number, t: ReturnType<typeof useLanguage>['t']): string {
  const ago = compactTimeKey(at)
  return t(ago.key, { count: ago.count })
}

export function IncidentCard({
  incident,
  next,
  onClose,
}: {
  incident: PublicIncident
  next: ReactNode
  onClose: () => void
}) {
  const { t } = useLanguage()
  const severity = getSeverityPresentation(incident.severity)
  return (
    <CardShell
      look={getHazardTypePresentation(incident.reportType)}
      title={t(getHazardTypePresentation(incident.reportType).labelKey)}
      place={placeName(incident)}
      time={t('map.detail.reported', { time: agoText(incident.submittedAt, t) })}
      onClose={onClose}
    >
      <p className="m-0 mt-3 flex flex-wrap items-center gap-1.5 text-[0.8125rem] font-bold">
        {isActiveIncident(incident) ? (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5"
            style={{ backgroundColor: severity.bg, color: severity.fg }}
          >
            <severity.icon size={15} />
            {t(severity.labelKey)}
          </span>
        ) : null}
        <span className="rounded-full bg-surface-100 px-2.5 py-1.5">
          {t(statusMeta(incident.status).labelKey)}
        </span>
      </p>
      {incident.verifiedAt ? (
        <p className="m-0 mt-2 flex items-center gap-1.5 text-[0.9375rem] leading-snug">
          <ShieldCheck size={18} aria-hidden="true" className="shrink-0 text-brand-600" />
          {t('map.checked', { time: agoText(incident.verifiedAt, t) })}
        </p>
      ) : null}
      {next}
      <Link
        to={`/report?type=${encodeURIComponent(incident.reportType)}`}
        className="mt-1 flex min-h-11 items-center justify-center text-center text-[0.9375rem] font-bold text-brand-600 no-underline"
      >
        {t('map.detail.reportSimilar')}
      </Link>
    </CardShell>
  )
}

/** Nothing to do here but not to drive there, so the card has no button. */
export function RoadCard({
  road,
  place,
  onClose,
}: {
  road: ClosedRoad
  place: string
  onClose: () => void
}) {
  const { t } = useLanguage()
  const words = useRoadWords()
  const now = useNow()
  return (
    <CardShell
      look={ROAD_LOOK[road.state]}
      isOld={isOldRoadWord(road, now)}
      title={road.name}
      place={place}
      time={t('help.saidAt', { time: agoText(road.updatedAt, t) })}
      onClose={onClose}
    >
      <p className="m-0 mt-3 text-[1.0625rem] font-bold leading-snug">{words(road)}</p>
      {road.note ? <p className="m-0 mt-1 text-base leading-snug">{road.note}</p> : null}
      <p className="m-0 mt-2 text-[0.9375rem] leading-snug">{t('roads.others')}</p>
    </CardShell>
  )
}

export function MyReportCard({
  report,
  next,
  onClose,
  onWithdraw,
}: {
  report: MyReport
  /** The button to the next pin, when there is one. */
  next: ReactNode
  onClose: () => void
  /** Absent once responders have taken the report up. */
  onWithdraw: (() => void) | null
}) {
  const { t } = useLanguage()
  const timeline = buildTrackingTimeline(report)
  const stage = getOperationalStagePresentation(timeline.currentStage)
  return (
    <CardShell
      look={getHazardTypePresentation(report.reportType)}
      title={t('map.detail.yourReport', {
        hazard: t(getHazardTypePresentation(report.reportType).labelKey),
      })}
      place={report.municipalityLabel ?? t('town.province')}
      time={t('map.detail.reported', { time: agoText(report.submittedAt, t) })}
      onClose={onClose}
    >
      <p className="m-0 mt-3 flex items-start gap-2 rounded-2xl bg-brand-100 px-3.5 py-3 text-[0.9375rem] font-bold leading-snug">
        <stage.icon size={19} className="mt-px shrink-0 text-brand-600" />
        {t(timeline.headline)}
      </p>
      <Link
        to={`/track/${encodeURIComponent(report.publicRef)}`}
        className={`${BUTTON_CLASS} mt-3 bg-brand-600 text-white`}
      >
        {t('map.detail.viewFullResponse')}
      </Link>
      {next}
      {onWithdraw ? (
        <button
          type="button"
          onClick={onWithdraw}
          className="mt-1 min-h-11 w-full border-0 bg-transparent text-[0.9375rem] font-bold text-danger-600"
        >
          {t('map.peek.withdrawLabel')}
        </button>
      ) : null}
    </CardShell>
  )
}
