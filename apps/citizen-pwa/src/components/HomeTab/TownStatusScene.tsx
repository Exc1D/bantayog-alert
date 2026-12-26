import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, ChevronDown, MapPin } from 'lucide-react'
import { setHomeTown } from '../../hooks/useHomeTown.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useHaptics } from '../../lib/haptics.js'
import { relativeTimeKey } from '../../lib/time-ago.js'
import { getHazardTypePresentation, getSeverityPresentation } from '../../utils/status-registry.js'
import type { MessageKey } from '../../utils/translations.js'
import { MUNI_LABELS_SORTED } from '../SubmitReportForm/location-constants.js'
import { Bantay, type BantayMood } from './Bantay.js'
import type { TownStatus } from './town-status.js'
import { skyForHour, TownScene, type Sky } from './TownScene.js'

const CALM_KINDS: ReadonlySet<TownStatus['kind']> = new Set(['quiet', 'choose'])

function moodFor(status: TownStatus): BantayMood {
  if (status.kind === 'alert' && status.isEmergency) return 'alarm'
  if (status.kind === 'unknown') return 'lost'
  return CALM_KINDS.has(status.kind) ? 'happy' : 'alert'
}

function skyFor(status: TownStatus, now: number): Sky {
  if (status.kind === 'alert') return status.isEmergency ? 'emergency' : 'active'
  if (status.kind === 'active') return 'active'
  if (status.kind === 'unknown') return 'fog'
  return skyForHour(new Date(now).getHours())
}

function greetingKey(now: number): MessageKey {
  const hour = new Date(now).getHours()
  if (hour < 12) return 'home.greeting.morning'
  if (hour < 18) return 'home.greeting.afternoon'
  return 'home.greeting.evening'
}

/** The phone's own list picker: familiar, and works with every screen reader. */
function TownPicker({
  townId,
  isLarge = false,
}: {
  townId: string | undefined
  isLarge?: boolean
}) {
  const { t } = useLanguage()
  return (
    <label
      className={`relative inline-flex items-center gap-1.5 font-bold text-surface-900 focus-within:ring-4 focus-within:ring-surface-900 ${
        isLarge
          ? 'chunky mt-3 min-h-12 w-full justify-center rounded-2xl bg-[#FFC93C] px-4 text-lg [--edge:#C48F00]'
          : 'min-h-11 rounded-full bg-white px-3.5 text-base'
      }`}
    >
      <MapPin size={18} aria-hidden="true" className="text-[#D93A22]" />
      <span aria-hidden="true">
        {MUNI_LABELS_SORTED.find(({ id }) => id === townId)?.label ?? t('home.town.choose')}
      </span>
      <ChevronDown size={18} aria-hidden="true" />
      <select
        aria-label={t('home.town.label')}
        value={townId ?? ''}
        onChange={(event) => {
          setHomeTown(event.target.value)
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        <option value="" disabled>
          {t('home.town.choose')}
        </option>
        {MUNI_LABELS_SORTED.map(({ id, label }) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}

function AlertsBell({ unreadCount }: { unreadCount: number }) {
  const { t } = useLanguage()
  return (
    <Link
      to="/alerts"
      aria-label={unreadCount > 0 ? t('home.bellUnread', { count: unreadCount }) : t('home.bell')}
      className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white text-surface-900"
    >
      <Bell size={22} aria-hidden="true" />
      {unreadCount > 0 ? (
        <span
          data-testid="home-alert-badge"
          className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-danger-600 px-1 text-xs font-bold text-white"
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      ) : null}
    </Link>
  )
}

interface Message {
  title: string
  body?: string
}

type Translate = ReturnType<typeof useLanguage>['t']

function activeMessage(
  { incidents, isStale }: Extract<TownStatus, { kind: 'active' }>,
  place: string,
  now: number,
  t: Translate,
): Message {
  const count = incidents.length
  const title = t(count === 1 ? 'home.now.activeOne' : 'home.now.activeMany', { count, place })
  const newest = incidents[0]
  if (!newest) return { title }
  if (isStale) return { title, body: t('home.now.stale') }
  const hazard = t(getHazardTypePresentation(newest.reportType).labelKey)
  const ago = relativeTimeKey(newest.submittedAt, now)
  return {
    title,
    body: t('home.now.latest', { hazard, time: t(ago.key, { count: ago.count }) }),
  }
}

function statusMessage(status: TownStatus, place: string, now: number, t: Translate): Message {
  switch (status.kind) {
    case 'alert':
      return { title: status.alert.title, body: status.alert.body }
    case 'choose':
      return { title: t('home.now.chooseTitle'), body: t('home.now.chooseBody') }
    case 'checking':
      return { title: t('home.now.checking', { place }) }
    case 'unknown':
      return { title: t('home.now.unknownTitle', { place }), body: t('home.now.unknownBody') }
    case 'quiet':
      return { title: t('home.now.quietTitle', { place }), body: t('home.now.quietBody') }
    case 'active':
      return activeMessage(status, place, now, t)
  }
}

function Eyebrow({ status, now }: { status: TownStatus; now: number }) {
  const { t } = useLanguage()
  if (status.kind === 'quiet') {
    return <p className="m-0 text-sm font-bold text-brand-600">{t(greetingKey(now))}!</p>
  }
  if (status.kind !== 'alert') return null
  const severity = getSeverityPresentation(status.alert.severity)
  const ago = relativeTimeKey(status.alert.publishedAt, now)
  return (
    <p className="m-0 flex items-start gap-1.5 text-sm font-bold leading-snug text-danger-600">
      <severity.icon size={17} className="mt-px shrink-0" />
      <span>
        {t('home.now.officialAlert')}, {t(ago.key, { count: ago.count })}
      </span>
    </p>
  )
}

const ACTION_CLASS =
  'chunky mt-3 flex min-h-12 items-center justify-center rounded-2xl px-4 text-base font-bold text-white no-underline'

function StatusBubble({
  status,
  place,
  now,
  townId,
}: {
  status: TownStatus
  place: string
  now: number
  townId: string | undefined
}) {
  const { t } = useLanguage()
  const { title, body } = statusMessage(status, place, now, t)
  return (
    <div
      role="status"
      data-status={status.kind}
      className="relative mx-4 mt-3 rounded-[26px] bg-white px-5 pb-4 pt-3.5"
    >
      <Eyebrow status={status} now={now} />
      <h1 className="m-0 font-display text-[27px] font-extrabold leading-[1.08] text-surface-900">
        {title}
      </h1>
      {body ? (
        <p className="mt-1.5 line-clamp-4 text-[15px] leading-snug text-surface-700">{body}</p>
      ) : null}
      {status.kind === 'choose' ? <TownPicker townId={townId} isLarge /> : null}
      {status.kind === 'active' ? (
        <Link
          to={`/map?municipality=${encodeURIComponent(place)}`}
          className={`${ACTION_CLASS} bg-brand-600 [--edge:#074B4E]`}
        >
          {t('home.now.seeMap')}
        </Link>
      ) : null}
      {status.kind === 'alert' ? (
        <Link to="/alerts" className={`${ACTION_CLASS} bg-danger-600 [--edge:#821010]`}>
          {t('home.now.viewAlert')}
        </Link>
      ) : null}
      {/* The bubble's tail points at Bantay. */}
      <svg
        viewBox="0 0 30 22"
        aria-hidden="true"
        className="absolute -bottom-[18px] right-24 h-[20px] w-[30px]"
      >
        <path d="M0 0 H26 Q26 14 30 22 Q10 18 0 0Z" fill="#fff" />
      </svg>
    </div>
  )
}

/** Tap Bantay and he hops. Only on calm days; otherwise he is on duty. */
function PettableBantay({ mood, isCalm }: { mood: BantayMood; isCalm: boolean }) {
  const { t } = useLanguage()
  const haptics = useHaptics()
  const [pets, setPets] = useState(0)
  const size = 'block h-[190px] w-auto'

  if (!isCalm) return <Bantay mood={mood} className={size} />
  return (
    <button
      type="button"
      aria-label={t('home.pet')}
      onClick={() => {
        setPets((count) => count + 1)
        haptics.light()
      }}
      className="relative block border-0 bg-transparent p-0"
    >
      <span key={pets} className={`block ${pets > 0 ? 'bantay-hop' : ''}`}>
        <Bantay mood={mood} className={size} />
      </span>
      {pets > 0 ? (
        <span
          key={`heart-${String(pets)}`}
          aria-hidden="true"
          className="bantay-heart pointer-events-none absolute left-1/2 top-4 -ml-7 w-14 text-center text-4xl"
        >
          <svg viewBox="0 0 32 30" className="mx-auto h-12 w-12">
            <path
              d="M16 29 C4 20 1 14 1 9 C1 4 5 1 9 1 C12 1 15 3 16 6 C17 3 20 1 23 1 C27 1 31 4 31 9 C31 14 28 20 16 29Z"
              fill="#FF4F6D"
              stroke="#fff"
              strokeWidth="2"
            />
          </svg>
        </span>
      ) : null}
    </button>
  )
}

export function TownStatusScene({
  now,
  status,
  townId,
  unreadAlertCount,
}: {
  now: number
  status: TownStatus
  townId: string | undefined
  unreadAlertCount: number
}) {
  const isCalm = CALM_KINDS.has(status.kind)
  const place = MUNI_LABELS_SORTED.find(({ id }) => id === townId)?.label ?? ''
  return (
    <header
      data-testid="town-scene"
      data-calm={isCalm}
      className="relative isolate overflow-hidden"
    >
      <div className="absolute inset-0 -z-10">
        <TownScene sky={skyFor(status, now)} />
      </div>
      <div
        className="flex items-center justify-between px-4"
        style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
      >
        {townId ? <TownPicker townId={townId} /> : <span />}
        <AlertsBell unreadCount={unreadAlertCount} />
      </div>
      <StatusBubble status={status} place={place} now={now} townId={townId} />
      <div className="mt-3 flex justify-end pr-6">
        <PettableBantay mood={moodFor(status)} isCalm={isCalm} />
      </div>
    </header>
  )
}
