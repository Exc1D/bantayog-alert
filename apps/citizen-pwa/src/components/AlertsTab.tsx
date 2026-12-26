import { useState } from 'react'
import { Building2, ChevronRight, MapPin } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useAlertReadState } from '../hooks/useAlertReadState.js'
import { useAlerts } from '../hooks/useAlerts.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { compactTimeKey } from '../lib/time-ago.js'
import { getSeverityPresentation } from '../utils/status-registry.js'
import { AlertDetailSheet } from './AlertDetailSheet.js'
import { Bantay, type BantayMood } from './HomeTab/Bantay.js'
import { byUrgency, isCurrentAlert, isEmergencyAlert } from './HomeTab/town-status.js'
import { skyForHour, TownScene, type Sky } from './HomeTab/TownScene.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'

type ListedAlert = AlertDoc & { issuedBy?: string }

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
  const { t } = useLanguage()
  const severity = getSeverityPresentation(alert.severity)
  const published = compactTimeKey(alert.publishedAt)
  const towns = (alert.municipalityIds ?? []).map((id) => MUNICIPALITY_LABELS[id] ?? id).join(', ')
  return (
    <button
      type="button"
      data-testid={`alert-card-${alert.id}`}
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-3xl border-0 p-4 text-left text-surface-900 active:brightness-95 ${
        isCurrent ? 'bg-[#FFE9E3]' : 'bg-surface-100'
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-[13px] text-surface-700">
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
        <span className="mt-2 block font-display text-[21px] font-extrabold leading-[1.15]">
          {alert.title}
        </span>
        <span className="mt-1 line-clamp-3 block text-[15px] leading-snug text-surface-700">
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
      <ChevronRight size={22} aria-hidden="true" className="shrink-0 text-surface-600" />
    </button>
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

function WatchMessage({
  watch,
  currentCount,
  isStale,
}: {
  watch: Watch
  currentCount: number
  isStale: boolean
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
        <p>{t('alerts.emptyBody')}</p>
      </div>
    )
  }
  return (
    <div role="status">
      <p className={`font-bold ${watch === 'emergency' ? 'text-danger-600' : ''}`}>
        {watch === 'emergency'
          ? t('alerts.emergencyStrip')
          : t(currentCount === 1 ? 'alerts.currentOne' : 'alerts.currentMany', {
              count: currentCount,
            })}
      </p>
      {isStale ? <p>{t('home.now.stale')}</p> : null}
    </div>
  )
}

export function AlertsTab() {
  const { alerts, loading, error } = useAlerts()
  const { language, t } = useLanguage()
  const { markAsRead, isUnread, unreadCount } = useAlertReadState()
  const [selectedAlert, setSelectedAlert] = useState<ListedAlert | null>(null)
  const [openedAt] = useState(() => Date.now())

  const current = alerts.filter((alert) => isCurrentAlert(alert, openedAt)).sort(byUrgency)
  const earlier = alerts
    .filter((alert) => !isCurrentAlert(alert, openedAt))
    .sort((a, b) => b.publishedAt - a.publishedAt)
  const watch = watchFor(current, loading, Boolean(error))
  const sky = skyFor(watch, openedAt)
  const unread = unreadCount(alerts.map(({ id }) => id))
  const groups = [
    { titleKey: 'alerts.currentTitle', list: current, isCurrent: true },
    { titleKey: 'alerts.earlierTitle', list: earlier, isCurrent: false },
  ] as const

  return (
    <div lang={language} className="h-full overflow-y-auto bg-white">
      <div className="mx-auto w-full max-w-lg pb-10">
        <header
          data-calm={watch === 'quiet'}
          className="relative isolate overflow-hidden px-4"
          style={{ paddingTop: 'max(16px, env(safe-area-inset-top, 0px))' }}
        >
          <div className="absolute inset-0 -z-10">
            <TownScene sky={sky} gifts={[]} />
          </div>
          <div className="rounded-[26px] bg-white px-5 pb-4 pt-3 text-[15px] leading-snug text-surface-900 [&_p]:m-0">
            <h1 className="m-0 font-display text-[27px] font-extrabold leading-[1.1]">
              {t('alerts.title')}
            </h1>
            <WatchMessage watch={watch} currentCount={current.length} isStale={Boolean(error)} />
            {unread > 0 ? (
              <p className="text-surface-700">
                {t(unread === 1 ? 'alerts.unreadOne' : 'alerts.unreadMany', { count: unread })}
              </p>
            ) : null}
          </div>
          <Bantay
            mood={MOOD[watch]}
            isNight={sky === 'night'}
            className="ml-auto mt-3 block h-[150px] w-auto short:h-24"
          />
        </header>

        {groups.map(({ titleKey, list, isCurrent }) =>
          list.length > 0 ? (
            <section key={titleKey} className="px-4 pt-5">
              <h2 className="m-0 mb-3 font-display text-[22px] font-extrabold leading-tight text-surface-900">
                {t(titleKey)}
              </h2>
              <div className="grid grid-cols-1 gap-3">
                {list.map((alert) => (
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
                ))}
              </div>
            </section>
          ) : null,
        )}
      </div>

      <AlertDetailSheet
        alert={selectedAlert}
        open={selectedAlert !== null}
        onClose={() => {
          setSelectedAlert(null)
        }}
      />
    </div>
  )
}
