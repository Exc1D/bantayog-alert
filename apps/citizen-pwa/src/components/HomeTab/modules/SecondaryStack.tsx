import { Link } from 'react-router-dom'
import {
  getHazardTypePresentation,
  getOperationalStagePresentation,
  getSeverityPresentation,
} from '../../../utils/status-registry.js'
import type { MunicipalityContact } from '../../../hooks/useMunicipalityContact.js'
import { useLanguage } from '../../../hooks/useLanguage.js'
import type { MessageKey } from '../../../utils/translations.js'
import type { MyReport, PublicIncident } from '../../MapTab/types.js'

interface LocationPoint {
  lat: number
  lng: number
}

interface YourReportCardProps {
  error?: unknown
  loading?: boolean
  onRetry?: () => void
  reports: MyReport[]
}

interface NearbyCardProps {
  error?: unknown
  incidents: PublicIncident[]
  loading: boolean
  onRetry?: () => void
  userLocation?: LocationPoint
}

interface EmergencyContactsCardProps {
  contact: MunicipalityContact
}

const REPORT_STAGE_BY_STATUS: Record<MyReport['status'], string> = {
  acknowledged: 'response_coordinated',
  assigned: 'response_coordinated',
  awaiting_verify: 'being_reviewed',
  cancelled: 'not_accepted',
  cancelled_false_report: 'not_accepted',
  closed: 'addressed',
  draft_inbox: 'saved',
  en_route: 'response_coordinated',
  merged_as_duplicate: 'not_accepted',
  new: 'received',
  on_scene: 'response_coordinated',
  queued: 'saved',
  rejected: 'not_accepted',
  reopened: 'being_reviewed',
  resolved: 'addressed',
  verified: 'being_reviewed',
}

const EARTH_RADIUS_KM = 6_371

function isKnownLocation(location: LocationPoint | undefined): location is LocationPoint {
  return Boolean(location && Number.isFinite(location.lat) && Number.isFinite(location.lng))
}

function latestReport(reports: MyReport[]): MyReport | null {
  return (
    [...reports].sort(
      (left, right) =>
        (right.lastStatusAt ?? right.submittedAt) - (left.lastStatusAt ?? left.submittedAt),
    )[0] ?? null
  )
}

function distanceKm(from: LocationPoint, to: LocationPoint): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const deltaLat = toRadians(to.lat - from.lat)
  const deltaLng = toRadians(to.lng - from.lng)
  const startLat = toRadians(from.lat)
  const endLat = toRadians(to.lat)
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(startLat) * Math.cos(endLat) * Math.sin(deltaLng / 2) ** 2
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function distanceBandKey(km: number): MessageKey {
  if (km < 1) return 'home.nearby.within1'
  if (km < 5) return 'home.nearby.km1to5'
  if (km < 15) return 'home.nearby.km5to15'
  return 'home.nearby.km15plus'
}

function phoneHref(hotline: string): string | undefined {
  const normalized = hotline.replace(/[^\d+]/g, '')
  if (!/\d/.test(normalized)) return undefined
  return `tel:${normalized}`
}

function CardSkeleton({ label, minHeight }: { label: string; minHeight: string }) {
  return (
    <section
      data-home-slot={label}
      className={`${minHeight} border-b border-surface-200 px-5 py-5`}
    >
      <div className="h-3 w-28 rounded bg-surface-200" />
      <div className="mt-4 h-4 w-4/5 rounded bg-surface-200" />
      <div className="mt-2 h-4 w-3/5 rounded bg-surface-200" />
    </section>
  )
}

function RetryButton({ label, onRetry }: { label: string; onRetry?: () => void }) {
  if (!onRetry) return null
  return (
    <button
      type="button"
      onClick={onRetry}
      className="mt-3 rounded-full border border-surface-300 px-3 py-1.5 text-xs font-bold text-surface-700 active:bg-surface-100"
    >
      {label}
    </button>
  )
}

export function YourReportCard({ error, loading = false, onRetry, reports }: YourReportCardProps) {
  const { t } = useLanguage()
  if (loading) return <CardSkeleton label="Your report" minHeight="min-h-28" />

  if (error) {
    return (
      <section
        data-home-slot="Your report"
        className="min-h-28 border-b border-surface-200 px-5 py-5"
      >
        <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
          {t('home.report.title')}
        </p>
        <p role="alert" className="mt-3 text-sm font-semibold text-danger-600">
          {t('home.report.error')}
        </p>
        <RetryButton label={t('home.report.retry')} {...(onRetry ? { onRetry } : {})} />
      </section>
    )
  }

  const report = latestReport(reports)
  if (!report) {
    return (
      <section
        data-home-slot="Your report"
        className="min-h-28 border-b border-surface-200 px-5 py-5"
      >
        <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
          {t('home.report.title')}
        </p>
        <p className="mt-3 text-base font-bold text-surface-900">{t('home.report.none')}</p>
        <p className="mt-1 text-sm text-surface-600">{t('home.report.noneBody')}</p>
      </section>
    )
  }

  const stage = getOperationalStagePresentation(REPORT_STAGE_BY_STATUS[report.status])
  const StageIcon = stage.icon
  const hazard = getHazardTypePresentation(report.reportType)
  const stageLabel = t(stage.labelKey)

  return (
    <section
      data-home-slot="Your report"
      className="min-h-28 border-b border-surface-200 px-5 py-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
            {t('home.report.title')}
          </p>
          <p className="mt-2 truncate text-base font-bold text-surface-900">{t(hazard.labelKey)}</p>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.08em] text-surface-500">
            {report.publicRef}
          </p>
        </div>
        <span
          aria-label={t('home.report.status', { label: stageLabel })}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface-100 px-3 py-1.5 text-xs font-bold"
          style={{ color: stage.colorToken }}
        >
          <StageIcon size={14} aria-hidden="true" />
          {stageLabel}
        </span>
      </div>
      <Link
        to={`/track/${encodeURIComponent(report.publicRef)}`}
        className="mt-4 inline-flex min-h-11 items-center rounded-full bg-surface-900 px-4 text-xs font-bold text-white active:bg-surface-700"
      >
        {t('common.viewReport')}
      </Link>
    </section>
  )
}

export function NearbyCard({ error, incidents, loading, onRetry, userLocation }: NearbyCardProps) {
  const { t } = useLanguage()
  if (loading) return <CardSkeleton label="Nearby" minHeight="min-h-28" />

  if (error && incidents.length === 0) {
    return (
      <section data-home-slot="Nearby" className="min-h-28 border-b border-surface-200 px-5 py-5">
        <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
          {t('home.nearby.title')}
        </p>
        <p role="alert" className="mt-3 text-sm font-semibold text-danger-600">
          {t('home.nearby.error')}
        </p>
        <RetryButton label={t('home.nearby.retry')} {...(onRetry ? { onRetry } : {})} />
      </section>
    )
  }

  if (!isKnownLocation(userLocation)) {
    return (
      <section data-home-slot="Nearby" className="min-h-28 border-b border-surface-200 px-5 py-5">
        <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
          {t('home.nearby.title')}
        </p>
        <p className="mt-3 text-sm text-surface-600">{t('home.nearby.unknown')}</p>
      </section>
    )
  }

  const nearby = incidents
    .filter((incident) => isKnownLocation(incident.publicLocation))
    .map((incident) => ({ incident, distance: distanceKm(userLocation, incident.publicLocation) }))
    .sort((left, right) => left.distance - right.distance)
    .slice(0, 3)

  if (nearby.length === 0) {
    return (
      <section data-home-slot="Nearby" className="min-h-28 border-b border-surface-200 px-5 py-5">
        <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
          {t('home.nearby.title')}
        </p>
        <p className="mt-3 text-sm text-surface-600">{t('home.nearby.empty')}</p>
      </section>
    )
  }

  return (
    <section data-home-slot="Nearby" className="min-h-28 border-b border-surface-200 px-5 py-5">
      <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
        {t('home.nearby.title')}
      </p>
      <ul className="mt-3 space-y-3">
        {nearby.map(({ incident, distance }) => {
          const hazard = getHazardTypePresentation(incident.reportType)
          const severity = getSeverityPresentation(incident.severity)
          const hazardLabel = t(hazard.labelKey)
          const severityLabel = t(severity.labelKey)
          const SeverityIcon = severity.icon
          const municipality = incident.municipalityLabel.trim()
          const mapHref =
            municipality === '' ? '/map' : `/map?municipality=${encodeURIComponent(municipality)}`
          return (
            <li key={incident.id}>
              <Link
                to={mapHref}
                aria-label={
                  municipality === ''
                    ? t('home.nearby.viewOnMap', { hazard: hazardLabel })
                    : t('home.nearby.viewOnMapIn', { hazard: hazardLabel, place: municipality })
                }
                className="flex min-h-11 items-start justify-between gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
              >
                <div className="min-w-0">
                  <p className="m-0 text-sm font-bold text-surface-900">{hazardLabel}</p>
                  <p className="mt-1 text-xs font-semibold text-surface-500">
                    {t(distanceBandKey(distance))}
                  </p>
                </div>
                <span
                  aria-label={t('home.brief.nearbySeverity', { label: severityLabel })}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold"
                  style={{ backgroundColor: severity.bg, color: severity.fg }}
                >
                  <SeverityIcon size={13} aria-hidden="true" />
                  {severityLabel}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function EmergencyContactsCard({ contact }: EmergencyContactsCardProps) {
  const { t } = useLanguage()
  const href = phoneHref(contact.hotline)

  return (
    <section data-home-slot="Emergency contacts" className="min-h-24 px-5 py-5">
      <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
        {t('home.contacts.title')}
      </p>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-0 text-base font-bold text-surface-900">{contact.label}</p>
          <p className="mt-1 text-sm text-surface-600">{contact.hotline}</p>
        </div>
        {href ? (
          <a
            href={href}
            aria-label={t('home.contacts.callLabel', { label: contact.label })}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-brand-600 px-4 text-xs font-bold text-white active:bg-brand-700"
          >
            {t('home.contacts.call')}
          </a>
        ) : (
          <p role="alert" className="m-0 text-xs font-semibold text-danger-600">
            {t('home.contacts.unavailable')}
          </p>
        )}
      </div>
    </section>
  )
}
