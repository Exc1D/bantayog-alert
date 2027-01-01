import { skyForHour, type Sky } from '@bantayog/shared-ui/sky'
import { useEffect, useState, type ReactNode } from 'react'
import { Building2, ChevronRight, MapPin } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useAlertReadState } from '../hooks/useAlertReadState.js'
import { useAlerts } from '../hooks/useAlerts.js'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { compactTimeKey } from '../lib/time-ago.js'
import { getSeverityPresentation } from '../utils/status-registry.js'
import type { MessageKey } from '../utils/translations.js'
import { AlertDetailSheet } from './AlertDetailSheet.js'
import { EmergencyCalls } from './EmergencyCalls.js'
import type { BantayMood } from '@bantayog/shared-ui/bantay'
import { byUrgency, isCurrentAlert, isEmergencyAlert, isEvacuation } from './HomeTab/town-status.js'
import { BackButton } from './BackButton.js'
import { SceneHeader } from './SceneHeader.js'
import { SignalGuide, SignalNote } from './SignalGuide.js'
import { MoreNumbers, PlacesToGo } from './TownHelp.js'
import { signalOf } from '../lib/wind-signal.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'

type ListedAlert = AlertDoc & { issuedBy?: string }

function townNames(alert: ListedAlert): string {
  return (alert.municipalityIds ?? []).map((id) => MUNICIPALITY_LABELS[id] ?? id).join(', ')
}

/** Spans only, so it can sit inside a button. */
function AlertFacts({
  alert,
  isUnread,
  isWhole = false,
}: {
  alert: ListedAlert
  isUnread: boolean
  isWhole?: boolean
}) {
  const { t } = useLanguage()
  const severity = getSeverityPresentation(alert.severity)
  const published = compactTimeKey(alert.publishedAt)
  const towns = townNames(alert)
  return (
    <span className="block min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-surface-700">
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold"
          style={{ backgroundColor: severity.bg, color: severity.fg }}
        >
          <severity.icon size={14} />
          <span>{t(severity.labelKey)}</span>
        </span>
        <span>{t(published.key, { count: published.count })}</span>
        {isUnread ? (
          <span className="rounded-full bg-danger-600 px-2 py-0.5 text-xs font-bold text-white">
            {t('alerts.new')}
          </span>
        ) : null}
      </span>
      <span
        className={`mt-2 block text-balance font-display font-extrabold leading-[1.15] ${isWhole ? 'text-2xl' : 'text-[1.3125rem]'}`}
      >
        {alert.title}
      </span>
      {alert.overNote === undefined ? null : (
        <span className="mt-1 block whitespace-pre-wrap text-[1.0625rem] font-bold leading-snug">
          {t('alerts.over')} {alert.overNote}
        </span>
      )}
      <span
        className={
          isWhole
            ? 'mt-1.5 block whitespace-pre-wrap text-[1.0625rem] leading-normal text-surface-900'
            : 'mt-1 line-clamp-3 text-[0.9375rem] leading-snug text-surface-700'
        }
      >
        {alert.body}
      </span>
      {towns ? (
        <span className="mt-2 flex items-center gap-1.5 text-sm font-semibold">
          <MapPin size={16} aria-hidden="true" className="shrink-0" />
          <span>{towns}</span>
        </span>
      ) : null}
      {alert.issuedBy ? (
        <span className="mt-1 flex items-center gap-1.5 text-sm text-surface-700">
          <Building2 size={16} aria-hidden="true" className="shrink-0" />
          <span>{t('alerts.issuedBy', { issuer: alert.issuedBy })}</span>
        </span>
      ) : null}
    </span>
  )
}

function AlertCard({
  alert,
  isCurrent,
  isUnread,
  onClick,
}: {
  alert: ListedAlert
  isCurrent: boolean
  isUnread: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-testid={`alert-card-${alert.id}`}
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-3xl border-0 p-4 text-left text-surface-900 active:brightness-95 ${
        isCurrent ? 'bg-[#FFE9E3]' : 'bg-surface-100'
      }`}
    >
      <AlertFacts alert={alert} isUnread={isUnread} />
      <ChevronRight size={22} aria-hidden="true" className="shrink-0 text-surface-600" />
    </button>
  )
}

const STEPS = {
  leave: ['alerts.do.leave', 'alerts.do.takeBag', 'alerts.do.goThere'],
  highGround: ['alerts.do.highGround', 'alerts.do.takeBag', 'alerts.do.stayUp'],
  storm: ['alerts.do.listen', 'alerts.do.away', 'alerts.do.ready'],
  other: ['alerts.do.listen'],
} as const satisfies Record<string, readonly MessageKey[]>

const HIGH_GROUND = ['tsunami', 'tsunami_warning', 'storm_surge', 'storm_surge_warning']

/** The sea comes faster than any other danger, so it decides what to do first. */
function stepsFor(alerts: ListedAlert[]): readonly MessageKey[] {
  const urgent = alerts.filter(isEmergencyAlert)
  if (urgent.some(({ kind = '' }) => HIGH_GROUND.includes(kind))) return STEPS.highGround
  if (urgent.some(isEvacuation)) return STEPS.leave
  return urgent.some((alert) => signalOf(alert) !== null) ? STEPS.storm : STEPS.other
}

/** The alert says what is coming. This says what to do, in three lines. */
function WhatToDo({ alerts }: { alerts: ListedAlert[] }) {
  const { t } = useLanguage()
  return (
    <section aria-labelledby="alert-do-title" className="mt-4 text-surface-900">
      <h3 id="alert-do-title" className="m-0 font-display text-xl font-extrabold leading-tight">
        {t('alerts.do.title')}
      </h3>
      <ol className="m-0 mt-2 grid list-none grid-cols-1 gap-2 p-0">
        {stepsFor(alerts).map((step, index) => (
          <li
            key={step}
            className="flex items-baseline gap-2.5 text-base font-semibold leading-snug"
          >
            <span
              aria-hidden="true"
              className="w-4 shrink-0 text-center font-display text-xl font-extrabold leading-none"
            >
              {index + 1}
            </span>
            {t(step)}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** With one alert in effect there is nothing to choose: show all of it, and who to call. */
function OnlyAlert({ alert }: { alert: ListedAlert }) {
  const { isUnread, markAsRead } = useAlertReadState()
  const isNew = isUnread(alert.id)
  useEffect(() => {
    if (isNew) markAsRead(alert.id)
  }, [alert.id, isNew, markAsRead])
  return (
    <article className="rounded-3xl bg-[#FFE9E3] p-4 text-surface-900">
      <AlertFacts alert={alert} isUnread={false} isWhole />
      <SignalNote alert={alert} />
      {isEmergencyAlert(alert) ? <WhatToDo alerts={[alert]} /> : null}
      <EmergencyCalls />
    </article>
  )
}

type Watch = 'checking' | 'unknown' | 'quiet' | 'advisory' | 'emergency'

const MOOD: Record<Watch, BantayMood> = {
  checking: 'alert',
  unknown: 'lost',
  quiet: 'happy',
  advisory: 'alert',
  emergency: 'alarm',
}

function watchFor(current: ListedAlert[], isLoading: boolean, hasError: boolean): Watch {
  if (current.some(isEmergencyAlert)) return 'emergency'
  if (current.length > 0) return 'advisory'
  if (hasError) return 'unknown'
  return isLoading ? 'checking' : 'quiet'
}

function skyFor(watch: Watch, openedAt: number): Sky {
  if (watch === 'emergency') return 'emergency'
  if (watch === 'unknown') return 'fog'
  return skyForHour(new Date(openedAt).getHours())
}

const CLOCK = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' })

function WatchMessage({
  watch,
  currentCount,
  isStale,
  checkedAt,
}: {
  watch: Watch
  currentCount: number
  isStale: boolean
  checkedAt: number | null
}) {
  const { t } = useLanguage()
  if (watch === 'checking') return <p role="status">{t('alerts.loading')}…</p>
  if (watch === 'unknown') {
    return (
      <div role="alert">
        <p className="font-bold">{t('alerts.error')}</p>
        <p>{t('home.now.unknownBody')}</p>
      </div>
    )
  }
  if (watch === 'quiet') {
    return (
      <div role="status">
        <p className="font-bold">{t('alerts.empty')}</p>
        {checkedAt ? <p>{t('alerts.checkedAt', { time: CLOCK.format(checkedAt) })}</p> : null}
      </div>
    )
  }
  return (
    <div role="status">
      {/* One alert is right below, under "In effect now". */}
      {currentCount > 1 ? (
        <p className="font-bold">{t('alerts.currentMany', { count: currentCount })}</p>
      ) : null}
      {isStale ? <p>{t('home.now.stale')}</p> : null}
    </div>
  )
}

function AlertGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="px-4 pt-5">
      <h2 className="m-0 mb-3 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900">
        {title}
      </h2>
      <div className="grid grid-cols-1 gap-3">{children}</div>
    </section>
  )
}

export function AlertsTab() {
  const { alerts, loading, error, checkedAt } = useAlerts()
  const { language, t } = useLanguage()
  const { markAsRead, isUnread } = useAlertReadState()
  const [selectedAlert, setSelectedAlert] = useState<ListedAlert | null>(null)
  const [openedAt] = useState(() => Date.now())
  const townId = useHomeTown()

  const current = alerts.filter((alert) => isCurrentAlert(alert, openedAt)).sort(byUrgency)
  const earlier = alerts
    .filter((alert) => !isCurrentAlert(alert, openedAt))
    .sort((a, b) => b.publishedAt - a.publishedAt)
  const watch = watchFor(current, loading, Boolean(error))
  const onlyAlert = current.length === 1 ? current[0] : undefined
  const isQuiet = current.length === 0
  const signal = current.map(signalOf).find((level) => level !== null) ?? null
  const card = (alert: ListedAlert, isCurrent: boolean) => (
    <AlertCard
      key={alert.id}
      alert={alert}
      isCurrent={isCurrent}
      isUnread={isUnread(alert.id)}
      onClick={() => {
        setSelectedAlert(alert)
        markAsRead(alert.id)
      }}
    />
  )

  return (
    <div lang={language} className="h-full overflow-y-auto bg-white">
      <div className="mx-auto w-full max-w-lg pb-10">
        <SceneHeader
          title={t('alerts.title')}
          sky={skyFor(watch, openedAt)}
          mood={MOOD[watch]}
          // In an emergency the warning comes before the picture.
          isCompact={!isQuiet}
          isAlertNamed={isQuiet}
          controls={<BackButton />}
        >
          <WatchMessage
            watch={watch}
            currentCount={current.length}
            isStale={Boolean(error)}
            checkedAt={checkedAt}
          />
        </SceneHeader>

        {onlyAlert ? (
          <AlertGroup title={t('alerts.currentTitle')}>
            <OnlyAlert alert={onlyAlert} />
          </AlertGroup>
        ) : null}
        {current.length > 1 ? (
          <AlertGroup title={t('alerts.currentTitle')}>
            {current.map((alert) => card(alert, true))}
          </AlertGroup>
        ) : null}
        {watch === 'emergency' && !onlyAlert ? (
          <div className="px-4 pt-3">
            <WhatToDo alerts={current} />
          </div>
        ) : null}
        <div className="grid grid-cols-1 gap-7 px-4 pt-6 empty:hidden">
          <PlacesToGo townId={townId} isEmergency={watch === 'emergency'} />
          <MoreNumbers townId={townId} />
        </div>
        {earlier.length > 0 ? (
          <AlertGroup title={t('alerts.earlierTitle')}>
            {earlier.map((alert) => card(alert, false))}
          </AlertGroup>
        ) : null}
        <SignalGuide inEffect={signal} />
      </div>

      <AlertDetailSheet
        alert={selectedAlert}
        open={selectedAlert !== null}
        towns={selectedAlert ? townNames(selectedAlert) : ''}
        isCurrent={selectedAlert !== null && isCurrentAlert(selectedAlert, openedAt)}
        onClose={() => {
          setSelectedAlert(null)
        }}
      />
    </div>
  )
}
