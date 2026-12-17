import { Bell, MapPin } from 'lucide-react'
import { motion } from 'framer-motion'
import { getFreshnessPresentation } from '../../utils/status-registry.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

interface HomeHeaderProps {
  isEmergency?: boolean
  locationLabel?: string
  now: number
  onOpenAlerts: () => void
  prefersReducedMotion?: boolean
  unreadAlertCount: number
  updatedAt?: number
}

const HOME_EASE = [0.2, 0, 0, 1] as const

function headerMotionProps(prefersReducedMotion: boolean, delay: number) {
  if (prefersReducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: { duration: 0 },
    }
  }
  return {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    transition: { duration: 0.18, delay, ease: HOME_EASE },
  }
}

function greetingKey(now: number): MessageKey {
  const hour = new Date(now).getHours()
  if (hour < 12) return 'home.greeting.morning'
  if (hour < 18) return 'home.greeting.afternoon'
  return 'home.greeting.evening'
}

type Translate = ReturnType<typeof useLanguage>['t']

function timeAgo(timestamp: number, now: number, t: Translate): string {
  const elapsed = Math.max(0, now - timestamp)
  if (elapsed < MINUTE_MS) return t('home.ago.justNow')

  const unit: { divisor: number; one: MessageKey; many: MessageKey } =
    elapsed < HOUR_MS
      ? { divisor: MINUTE_MS, one: 'home.ago.minuteOne', many: 'home.ago.minuteMany' }
      : elapsed < DAY_MS
        ? { divisor: HOUR_MS, one: 'home.ago.hourOne', many: 'home.ago.hourMany' }
        : { divisor: DAY_MS, one: 'home.ago.dayOne', many: 'home.ago.dayMany' }
  const count = Math.floor(elapsed / unit.divisor)
  return t(count === 1 ? unit.one : unit.many, { count })
}

export function HomeHeader({
  isEmergency = false,
  locationLabel,
  now,
  onOpenAlerts,
  prefersReducedMotion = false,
  unreadAlertCount,
  updatedAt,
}: HomeHeaderProps) {
  const { t } = useLanguage()
  const hasUnread = unreadAlertCount > 0
  const badgeColor = getFreshnessPresentation('current').colorToken
  const bellLabel = hasUnread ? t('home.bellUnread', { count: unreadAlertCount }) : t('home.bell')

  return (
    <header className="border-b border-surface-200 px-5 pb-5 pt-6">
      <div className="flex min-h-[2.75rem] items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="m-0 text-xl font-bold leading-tight text-surface-900">
            {t(greetingKey(now))}
          </p>
          {locationLabel ? (
            <motion.p
              className="mt-2 flex items-center gap-1.5 text-sm font-medium text-surface-700"
              {...headerMotionProps(prefersReducedMotion, 0.04)}
            >
              <MapPin size={15} aria-hidden="true" />
              <span>{locationLabel}</span>
            </motion.p>
          ) : null}
          {updatedAt ? (
            <motion.p
              className="mt-1 text-xs font-medium text-surface-500"
              {...headerMotionProps(prefersReducedMotion, 0.36)}
            >
              {t('home.updated', { time: timeAgo(updatedAt, now, t) })}
            </motion.p>
          ) : null}
        </div>
        <button
          type="button"
          aria-label={bellLabel}
          data-alert-badge-host
          onClick={onOpenAlerts}
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-surface-700 active:bg-surface-100"
        >
          <Bell size={22} aria-hidden="true" />
          {hasUnread ? (
            <span
              data-testid="home-alert-badge"
              className={`${isEmergency ? '' : 'badge-shake'} absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white`}
              style={{ backgroundColor: badgeColor }}
            >
              {unreadAlertCount > 9 ? '9+' : String(unreadAlertCount)}
            </span>
          ) : null}
        </button>
      </div>
    </header>
  )
}
