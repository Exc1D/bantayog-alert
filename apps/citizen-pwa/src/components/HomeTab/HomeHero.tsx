import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { AlertDoc } from '@bantayog/shared-types'
import type { PublicIncident } from '../MapTab/types.js'
import {
  getFreshnessPresentation,
  getHazardTypePresentation,
  getSeverityPresentation,
  type StatusIcon,
} from '../../utils/status-registry.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

const SEVERITY_ORDER: Record<AlertDoc['severity'], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
}

interface HomeHeroProps {
  alerts: AlertDoc[]
  alertsError: Error | null
  alertsLoading: boolean
  hasKnownLocation: boolean
  incidents: PublicIncident[]
  incidentsError: unknown
  incidentsLoading: boolean
  locationLabel?: string
  reportsError: string | null
  reportsLoading: boolean
  updatedAt: number
}

interface StatusBadgeProps {
  ariaLabel: string
  background?: string
  color: string
  Icon: StatusIcon
  label: string
}

interface HeroCardProps {
  badge: ReactNode
  bodyClassName?: string
  children?: ReactNode
  className: string
  description: ReactNode
  style?: CSSProperties
  title: ReactNode
}

function formatCaughtUpThrough(timestamp: number): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

function displayPlace(locationLabel: string | undefined, fallback: string): string {
  const trimmed = locationLabel?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : fallback
}

function selectHeroAlert(alerts: AlertDoc[]): AlertDoc | null {
  return (
    [...alerts].sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.publishedAt - a.publishedAt,
    )[0] ?? null
  )
}

function selectPrimaryIncident(incidents: PublicIncident[]): PublicIncident | null {
  return [...incidents].sort((a, b) => b.submittedAt - a.submittedAt)[0] ?? null
}

function StatusBadge({ ariaLabel, background, color, Icon, label }: StatusBadgeProps) {
  return (
    <span
      aria-label={ariaLabel}
      className="inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold"
      style={{ backgroundColor: background ?? 'var(--surface-100)', color }}
    >
      <Icon size={14} aria-hidden="true" />
      {label}
    </span>
  )
}

function HomeHeroShell({ children }: { children: ReactNode }) {
  const { t } = useLanguage()
  return (
    <section
      data-home-slot="Your local brief"
      data-testid="home-hero"
      className="min-h-40 border-b border-surface-200 px-5 py-5"
    >
      <p className="m-0 text-xs font-bold uppercase tracking-[0.08em] text-surface-600">
        {t('home.brief.title')}
      </p>
      {children}
    </section>
  )
}

function HeroCard({
  badge,
  bodyClassName = 'text-surface-600',
  children,
  className,
  description,
  style,
  title,
}: HeroCardProps) {
  return (
    <HomeHeroShell>
      <div className={`mt-4 rounded-3xl border p-4 ${className}`} style={style}>
        {badge}
        <h1 className="mt-3 text-2xl font-black leading-tight text-surface-900">{title}</h1>
        <p className={`mt-2 text-sm leading-relaxed ${bodyClassName}`}>{description}</p>
        {children}
      </div>
    </HomeHeroShell>
  )
}

// The three "no verdict yet" heroes: still loading, a source failed, or no
// known area. None of them may say the area is calm.
const BRIEF_STATUS_HEROES = {
  loading: {
    freshness: 'unavailable',
    titleKey: 'home.brief.loadingTitle',
    bodyKey: 'home.brief.loadingBody',
  },
  error: { freshness: 'stale', titleKey: 'home.brief.errorTitle', bodyKey: 'home.brief.errorBody' },
  unknownArea: {
    freshness: 'unavailable',
    titleKey: 'home.brief.unknownTitle',
    bodyKey: 'home.brief.unknownBody',
  },
} as const satisfies Record<
  string,
  { freshness: 'unavailable' | 'stale'; titleKey: MessageKey; bodyKey: MessageKey }
>

function BriefStatusHero({ state }: { state: keyof typeof BRIEF_STATUS_HEROES }) {
  const { t } = useLanguage()
  const { freshness: freshnessState, titleKey, bodyKey } = BRIEF_STATUS_HEROES[state]
  const freshness = getFreshnessPresentation(freshnessState)
  const isStale = freshnessState === 'stale'
  return (
    <HeroCard
      badge={
        <StatusBadge
          ariaLabel={t('home.brief.status', { label: t(freshness.labelKey) })}
          {...(isStale ? { background: 'var(--warning-400)' } : {})}
          color={isStale ? 'var(--surface-900)' : freshness.colorToken}
          Icon={freshness.icon}
          label={t(freshness.labelKey)}
        />
      }
      className={isStale ? 'border-warning-400/30 bg-white' : 'border-surface-200 bg-white'}
      title={t(titleKey)}
      description={t(bodyKey)}
    />
  )
}

function AlertHero({ alert }: { alert: AlertDoc }) {
  const { t } = useLanguage()
  const severity = getSeverityPresentation(alert.severity)
  return (
    <HeroCard
      badge={
        <StatusBadge
          ariaLabel={t('home.brief.alertSeverity', { label: t(severity.labelKey) })}
          background={severity.bg}
          color={severity.fg}
          Icon={severity.icon}
          label={t(severity.labelKey)}
        />
      }
      bodyClassName="text-surface-700"
      className="shadow-sm"
      description={alert.body}
      style={{
        background: `linear-gradient(135deg, ${severity.bg}, #fff)`,
        borderColor: severity.fg,
      }}
      title={alert.title}
    >
      <Link
        to="/alerts"
        className="mt-4 inline-flex rounded-full bg-surface-900 px-4 py-2 text-sm font-bold text-white active:bg-surface-700"
      >
        {t('home.brief.viewAlert')}
      </Link>
    </HeroCard>
  )
}

function IncidentHero({ incidents }: { incidents: PublicIncident[] }) {
  const { t } = useLanguage()
  const primary = selectPrimaryIncident(incidents)
  if (!primary) return null

  const hazard = getHazardTypePresentation(primary.reportType)
  const severity = getSeverityPresentation(primary.severity)
  const count = incidents.length
  const hazardLabel = t(hazard.labelKey)
  const severityLabel = t(severity.labelKey)

  return (
    <HeroCard
      badge={
        <div className="flex flex-wrap gap-2">
          <StatusBadge
            ariaLabel={t('home.brief.nearbyHazard', { label: hazardLabel })}
            color={hazard.colorToken}
            Icon={hazard.icon}
            label={hazardLabel}
          />
          <StatusBadge
            ariaLabel={t('home.brief.nearbySeverity', { label: severityLabel })}
            background={severity.bg}
            color={severity.fg}
            Icon={severity.icon}
            label={severityLabel}
          />
        </div>
      }
      bodyClassName="text-surface-700"
      className="border-brand-600/20 bg-brand-50 shadow-sm"
      description={t('home.brief.latest', {
        hazard: hazardLabel,
        place: primary.municipalityLabel,
      })}
      title={t(count === 1 ? 'home.brief.incidentsOne' : 'home.brief.incidentsMany', { count })}
    >
      <Link
        to="/map"
        className="mt-4 inline-flex rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-white active:bg-brand-700"
      >
        {t('home.brief.openMap')}
      </Link>
    </HeroCard>
  )
}

function CalmHero({ locationLabel, updatedAt }: { locationLabel?: string; updatedAt: number }) {
  const { t } = useLanguage()
  const freshness = getFreshnessPresentation('empty_confirmed')
  const place = displayPlace(locationLabel, t('home.brief.thisArea'))
  return (
    <HeroCard
      badge={
        <StatusBadge
          ariaLabel={t('home.brief.status', { label: t(freshness.labelKey) })}
          background="var(--brand-50)"
          color={freshness.colorToken}
          Icon={freshness.icon}
          label={t(freshness.labelKey)}
        />
      }
      className="border-brand-600/15 bg-white shadow-sm"
      title={t('home.brief.calmTitle', { place })}
      description={t('home.brief.caughtUp', { time: formatCaughtUpThrough(updatedAt) })}
    />
  )
}

export function HomeHero({
  alerts,
  alertsError,
  alertsLoading,
  hasKnownLocation,
  incidents,
  incidentsError,
  incidentsLoading,
  locationLabel,
  reportsError,
  reportsLoading,
  updatedAt,
}: HomeHeroProps) {
  if (alertsLoading) return <BriefStatusHero state="loading" />
  if (alertsError) return <BriefStatusHero state="error" />

  const alert = selectHeroAlert(alerts)
  if (alert) return <AlertHero alert={alert} />

  if (reportsLoading || incidentsLoading) return <BriefStatusHero state="loading" />
  // Danger already known stays on screen even if the refresh failed.
  if (hasKnownLocation && incidents.length > 0) return <IncidentHero incidents={incidents} />
  if (reportsError || incidentsError) return <BriefStatusHero state="error" />
  if (!hasKnownLocation) return <BriefStatusHero state="unknownArea" />

  return <CalmHero {...(locationLabel ? { locationLabel } : {})} updatedAt={updatedAt} />
}
