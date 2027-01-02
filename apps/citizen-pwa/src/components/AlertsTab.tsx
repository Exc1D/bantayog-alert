import { skyForHour, type Sky } from '@bantayog/shared-ui/sky'
import { useEffect, useState, type ReactNode } from 'react'
import { Building2, ChevronRight, MapPin } from 'lucide-react'
import type { AlertDoc } from '@bantayog/shared-types'
import { useAlertReadState } from '../hooks/useAlertReadState.js'
import { useAlerts } from '../hooks/useAlerts.js'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { sentWhen, versionOf } from '../lib/sent-when.js'
import type { MessageKey } from '../utils/translations.js'
import { AlertBadge } from './AlertBadge.js'
import { AlertDetailSheet } from './AlertDetailSheet.js'
import { AlertFactLines } from './AlertFactLines.js'
import { AlertTitle } from './AlertTitle.js'
import { EmergencyCalls } from './EmergencyCalls.js'
import type { BantayMood } from '@bantayog/shared-ui/bantay'
import {
  byUrgency,
  coversTown,
  isCurrentAlert,
  isEmergencyAlert,
  isOnlyNews,
  townsOf,
  wayOut,
  type WayOut,
} from './HomeTab/town-status.js'
import { HighGroundFirst, OverWords } from './OverWords.js'
import { ChangedLine } from './ChangedLine.js'
import { IfYouAreNot, IfYouAreThere } from './OnlyThere.js'
import { ClosedRoads, LookAtRoads } from './ClosedRoads.js'
import { BackButton } from './BackButton.js'
import { RingOffer } from './RingOffer.js'
import { SceneHeader } from './SceneHeader.js'
import { SignalGuide, SignalNote } from './SignalGuide.js'
import { GoThere, MoreNumbers, PlacesToGo } from './TownHelp.js'
import { signalOf } from '../lib/wind-signal.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'

type ListedAlert = AlertDoc & { issuedBy?: string }

/** Which towns it is for, and which office says so. */
function WhoAndWhere({ alert }: { alert: ListedAlert }) {
  const { t } = useLanguage()
  const towns = townsOf(alert)
  return (
    <>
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
    </>
  )
}

/** Spans only, like everything here: it can sit inside a button. */
function OverLine({ alert }: { alert: AlertDoc }) {
  if (alert.overNote === undefined) return null
  return (
    <span className="mt-1 block whitespace-pre-wrap text-[1.0625rem] font-bold leading-snug">
      <OverWords alert={alert} />
    </span>
  )
}

/** How dangerous, and since when. Changed since somebody read it, it says so in red. */
function HowNew({
  alert,
  isCurrent,
  isUnread,
}: {
  alert: AlertDoc
  isCurrent: boolean
  isUnread: boolean
}) {
  const { t } = useLanguage()
  const isReadAgain = isCurrent && alert.changedAt !== undefined
  return (
    <>
      <span className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-surface-700">
        <AlertBadge alert={alert} isCurrent={isCurrent} />
        {isReadAgain ? null : <span>{sentWhen(alert, t)}</span>}
        {isUnread && isCurrent ? (
          <span className="rounded-full bg-danger-600 px-2 py-0.5 text-xs font-bold text-white">
            {t('alerts.new')}
          </span>
        ) : null}
      </span>
      {isReadAgain ? (
        <span className="mt-2 block">
          <ChangedLine alert={alert} />
        </span>
      ) : null}
    </>
  )
}

/** Spans only, so it can sit inside a button. */
function AlertFacts({
  alert,
  isCurrent = true,
  isUnread,
  out,
  isWhole = false,
}: {
  alert: ListedAlert
  isCurrent?: boolean
  isUnread: boolean
  out: WayOut | null
  isWhole?: boolean
}) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  return (
    <span className="block min-w-0 flex-1">
      <HowNew alert={alert} isCurrent={isCurrent} isUnread={isUnread} />
      <span
        className={`mt-2 block text-balance font-display font-extrabold leading-[1.15] ${isWhole ? 'text-2xl' : 'text-[1.3125rem]'}`}
      >
        <AlertTitle alert={alert} isCurrent={isCurrent} townId={townId} />
      </span>
      <OverLine alert={alert} />
      <AlertFactLines alert={alert} className={isWhole ? 'mt-1.5 text-[1.0625rem]' : 'mt-1'} />
      {isWhole && out?.to === 'high_ground' ? (
        <span className="mt-1 block text-[1.0625rem] font-bold leading-snug">
          {t('help.askHighGround')}
        </span>
      ) : null}
      <span
        className={
          isWhole
            ? 'mt-1.5 block whitespace-pre-wrap text-[1.0625rem] leading-normal text-surface-900'
            : 'mt-1 line-clamp-3 text-[0.9375rem] leading-snug text-surface-700'
        }
      >
        {alert.body}
      </span>
      <WhoAndWhere alert={alert} />
    </span>
  )
}

/** An order for the next town must never read as one for this town. */
function NotHere({ alert }: { alert: AlertDoc }) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  if (!townId || coversTown(alert, townId)) return null
  return (
    <span className="mb-2 block text-[1.0625rem] font-bold leading-snug">
      {t('alerts.notHere', { towns: townsOf(alert), town: MUNICIPALITY_LABELS[townId] ?? '' })}
    </span>
  )
}

function AlertCard({
  alert,
  isCurrent,
  isUnread,
  out,
  onClick,
}: {
  alert: ListedAlert
  isCurrent: boolean
  isUnread: boolean
  out: WayOut | null
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-testid={`alert-card-${alert.id}`}
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-3xl border-0 p-4 text-left text-surface-900 active:brightness-95 ${
        isCurrent && !isOnlyNews(alert) ? 'bg-[#FFE9E3]' : 'bg-surface-100'
      }`}
    >
      <span className="min-w-0 flex-1">
        <NotHere alert={alert} />
        <HighGroundFirst alert={alert} out={out} />
        <AlertFacts alert={alert} isCurrent={isCurrent} isUnread={isUnread} out={out} />
      </span>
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

function stepsFor(alert: ListedAlert, out: WayOut | null): readonly MessageKey[] {
  if (out) return out.to === 'high_ground' ? STEPS.highGround : STEPS.leave
  return signalOf(alert) !== null ? STEPS.storm : STEPS.other
}

function WhoseOrder({ order }: { order: AlertDoc | undefined }) {
  if (!order) return null
  return (
    <p className="m-0 mt-1 text-[1.0625rem] font-bold leading-snug empty:hidden">
      <IfYouAreThere alert={order} />
    </p>
  )
}

function AfterOrder({
  order,
  townId,
}: {
  order: AlertDoc | undefined
  townId: string | undefined
}) {
  if (!order) return null
  return (
    <>
      <LookAtRoads townId={townId} />
      <IfYouAreNot alert={order} />
    </>
  )
}

/** The alert says what is coming. This says what to do, in three lines. */
function WhatToDo({ alert, out }: { alert: ListedAlert; out: WayOut | null }) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  const isHere = coversTown(alert, townId)
  const order = isHere ? out?.alert : undefined
  const steps = isHere ? stepsFor(alert, out) : STEPS.other
  return (
    <section aria-labelledby="alert-do-title" className="mt-4 text-surface-900">
      <h3 id="alert-do-title" className="m-0 font-display text-xl font-extrabold leading-tight">
        {t('alerts.do.title')}
      </h3>
      <WhoseOrder order={order} />
      <ol className="m-0 mt-2 grid list-none grid-cols-1 gap-2 p-0">
        {steps.map((step, index) => (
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
      {isHere && out?.to === 'open_place' ? <GoThere townId={townId} /> : null}
      <AfterOrder order={order} townId={townId} />
    </section>
  )
}

/** The one that matters most here: all of it, whom to call, and what to do. */
function LeadingAlert({ alert, out }: { alert: ListedAlert; out: WayOut | null }) {
  const { isUnread, markAsRead } = useAlertReadState()
  const version = versionOf(alert)
  const isNew = isUnread(version)
  useEffect(() => {
    if (isNew) markAsRead(version)
  }, [version, isNew, markAsRead])
  return (
    <article
      className={`rounded-3xl p-4 text-surface-900 ${isOnlyNews(alert) ? 'bg-surface-100' : 'bg-[#FFE9E3]'}`}
    >
      <NotHere alert={alert} />
      <AlertFacts alert={alert} isUnread={false} out={out} isWhole />
      <EmergencyCalls />
      <SignalNote alert={alert} />
      {isEmergencyAlert(alert) ? <WhatToDo alert={alert} out={out} /> : null}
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

/** An emergency in the next town is news here, not a red sky. */
function watchFor(
  { current, isEmergencyHere }: ReturnType<typeof arrange>,
  isLoading: boolean,
  hasError: boolean,
): Watch {
  if (isEmergencyHere) return 'emergency'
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
  countHere,
  isStale,
  checkedAt,
}: {
  watch: Watch
  countHere: number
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
      {/* A single alert is right below. */}
      {countHere > 1 ? (
        <p className="font-bold">{t('alerts.currentMany', { count: countHere })}</p>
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

/** What people here have to do comes first, then what is for this town, then the rest. */
function arrange(alerts: ListedAlert[], now: number, townId: string | undefined) {
  const isHere = (alert: AlertDoc) => coversTown(alert, townId)
  const out = wayOut({ alerts, now, townId })
  const rank = (alert: AlertDoc) => (alert === out?.alert ? 0 : isHere(alert) ? 1 : 2)
  const current = alerts
    .filter((alert) => isCurrentAlert(alert, now))
    .sort((a, b) => rank(a) - rank(b) || byUrgency(a, b))
  const earlier = alerts
    .filter((alert) => !isCurrentAlert(alert, now))
    .sort((a, b) => b.publishedAt - a.publishedAt)
  const [first] = current
  const isLeading = first && (current.length === 1 || (isEmergencyAlert(first) && isHere(first)))
  const leading = isLeading ? first : undefined
  return {
    ...{ out, current, earlier, leading },
    others: current.filter((alert) => alert !== leading),
    countHere: current.filter(isHere).length,
    isEmergencyHere: current.some((alert) => isEmergencyAlert(alert) && isHere(alert)),
  }
}

/** In an emergency the warning comes before the picture. */
function AlertsHeader({
  watch,
  isQuiet,
  now,
  children,
}: {
  watch: Watch
  isQuiet: boolean
  now: number
  children: ReactNode
}) {
  const { t } = useLanguage()
  const look = { title: t('alerts.title'), sky: skyFor(watch, now), mood: MOOD[watch] }
  if (watch !== 'emergency') {
    return (
      <SceneHeader {...look} isCompact={!isQuiet} isAlertNamed={isQuiet} controls={<BackButton />}>
        {children}
      </SceneHeader>
    )
  }
  return (
    <>
      <SceneHeader {...look} isSlim isAlertNamed={false} leading={<BackButton />} />
      <div className="px-4 pt-3 text-base leading-snug text-surface-900 [&_p]:m-0">{children}</div>
    </>
  )
}

function OpenedAlert({
  alert,
  isCurrent,
  out,
  onClose,
}: {
  alert: ListedAlert | null
  isCurrent: boolean
  out: WayOut | null
  onClose: () => void
}) {
  return (
    <AlertDetailSheet
      alert={alert}
      open={alert !== null}
      towns={alert ? townsOf(alert) : ''}
      out={out}
      isCurrent={isCurrent}
      onClose={onClose}
    />
  )
}

export function AlertsTab() {
  const { alerts, loading, error, checkedAt } = useAlerts()
  const { language, t } = useLanguage()
  const { markAsRead, isUnread } = useAlertReadState()
  const [selectedAlert, setSelectedAlert] = useState<ListedAlert | null>(null)
  const [openedAt] = useState(() => Date.now())
  const townId = useHomeTown()

  const arranged = arrange(alerts, openedAt, townId)
  const { out, current, earlier, leading, others, countHere, isEmergencyHere } = arranged
  const watch = watchFor(arranged, loading, Boolean(error))
  const isQuiet = current.length === 0
  const signal = current.map(signalOf).find((level) => level !== null) ?? null
  const card = (alert: ListedAlert, isCurrent: boolean) => (
    <AlertCard
      key={alert.id}
      alert={alert}
      isCurrent={isCurrent}
      isUnread={isUnread(versionOf(alert))}
      out={out}
      onClick={() => {
        setSelectedAlert(alert)
        markAsRead(versionOf(alert))
      }}
    />
  )

  return (
    <div lang={language} className="h-full overflow-y-auto bg-white">
      <div className="mx-auto w-full max-w-lg pb-10">
        <AlertsHeader watch={watch} isQuiet={isQuiet} now={openedAt}>
          <WatchMessage
            watch={watch}
            countHere={countHere}
            isStale={Boolean(error)}
            checkedAt={checkedAt}
          />
        </AlertsHeader>

        {leading ? (
          <section aria-label={t('alerts.currentTitle')} className="px-4 pt-2">
            <LeadingAlert alert={leading} out={out} />
          </section>
        ) : null}
        {others.length > 0 ? (
          <AlertGroup title={t(leading ? 'alerts.alsoTitle' : 'alerts.currentTitle')}>
            {others.map((alert) => card(alert, true))}
          </AlertGroup>
        ) : null}
        <div className="grid grid-cols-1 gap-7 px-4 pt-6 empty:hidden">
          {/* From the sea only a high place helps, and the alert says so. */}
          {out?.to === 'high_ground' ? null : (
            <PlacesToGo townId={townId} isEmergency={isEmergencyHere} />
          )}
          <ClosedRoads townId={townId} />
          <MoreNumbers townId={townId} />
          <RingOffer about="warnings" isEmergency={isEmergencyHere} />
        </div>
        {earlier.length > 0 ? (
          <AlertGroup title={t('alerts.earlierTitle')}>
            {earlier.map((alert) => card(alert, false))}
          </AlertGroup>
        ) : null}
        <SignalGuide inEffect={signal} />
      </div>

      <OpenedAlert
        alert={selectedAlert}
        out={out}
        isCurrent={selectedAlert !== null && isCurrentAlert(selectedAlert, openedAt)}
        onClose={() => {
          setSelectedAlert(null)
        }}
      />
    </div>
  )
}
