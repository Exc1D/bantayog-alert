import { stormSky, skyForHour, type Sky } from '@bantayog/shared-ui/sky'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { setHomeTown, useHomeTown } from '../../hooks/useHomeTown.js'
import { usePageTitle } from '../../hooks/usePageTitle.js'
import { useIsOffline } from '../../hooks/useIsOffline.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useHaptics } from '../../lib/haptics.js'
import { changedWhen, sentWhen } from '../../lib/sent-when.js'
import { getSeverityPresentation } from '../../utils/status-registry.js'
import type { MessageKey } from '../../utils/translations.js'
import { MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { TownSelect } from '../TownSelect.js'
import { Bantay, type BantayMood } from '@bantayog/shared-ui/bantay'
import { Backpack } from './Backpack.js'
import type { TownGift } from './daily-questions.js'
import { AlertElsewhere, OtherAlerts } from './AlertRow.js'
import { ShareTown } from './ShareTown.js'
import { LivePins } from './LivePins.js'
import { GO_BAG_ITEMS, GO_BAG_SECTION_ID, type GoBag } from './go-bag.js'
import type { TownStatus, WayOut } from './town-status.js'
import { AlertFactLines } from '../AlertFactLines.js'
import { AlertTitle } from '../AlertTitle.js'
import { IfYouAreNot, IfYouAreThere } from '../OnlyThere.js'
import { EmergencyCalls } from '../EmergencyCalls.js'
import { LookAtRoads, useIsRoadShut } from '../ClosedRoads.js'
import { GoThere } from '../TownHelp.js'
import { isCalmStatus, moodWith, statusMessage } from './town-message.js'
import { SignalCaption } from '../SignalGuide.js'
import { TownScene } from './TownScene.js'

function skyFor(status: TownStatus, now: number): Sky {
  if (status.kind === 'alert') {
    if (status.signal) return stormSky(status.signal)
    return status.isEmergency ? 'emergency' : 'active'
  }
  if (status.kind === 'active') return 'active'
  if (status.kind === 'quiet' && !isCalmStatus(status)) return 'active'
  // Until we know, the sky does not play either.
  if (status.kind === 'unknown' || status.kind === 'checking') return 'fog'
  return skyForHour(new Date(now).getHours())
}

function greetingKey(now: number): MessageKey {
  const hour = new Date(now).getHours()
  if (hour < 12) return 'home.greeting.morning'
  if (hour < 18) return 'home.greeting.afternoon'
  return 'home.greeting.evening'
}

function AlertsBell({ unreadCount }: { unreadCount: number }) {
  const { t } = useLanguage()
  return (
    <Link
      to="/alerts"
      aria-label={unreadCount > 0 ? t('home.bellUnread', { count: unreadCount }) : t('home.bell')}
      className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white text-surface-900 large:h-[52px] large:w-[52px]"
    >
      <Bell size={22} aria-hidden="true" />
      {unreadCount > 0 ? (
        <span
          data-testid="home-alert-badge"
          className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-white bg-danger-600 px-1 text-xs font-bold text-white large:h-[22px] large:min-w-[22px] large:text-[12px]"
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      ) : null}
    </Link>
  )
}

export function Eyebrow({ status, now }: { status: TownStatus; now: number }) {
  const { t } = useLanguage()
  const isOffline = useIsOffline()
  if (status.kind === 'quiet') {
    if (!isCalmStatus(status)) return null
    return <p className="m-0 text-sm font-bold text-brand-600">{t(greetingKey(now))}!</p>
  }
  if (status.kind !== 'alert') return null
  const severity = getSeverityPresentation(status.alert.severity)
  const changed = changedWhen(status.alert, t, now)
  return (
    <p className="m-0 flex items-start gap-1.5 text-sm font-bold leading-snug text-danger-600 short:text-[0.8125rem]">
      <severity.icon size={17} className="mt-px shrink-0 short:hidden" />
      <span>
        {t('home.now.officialAlert')}
        {changed ? `. ${changed}` : `, ${sentWhen(status.alert, t, now)}`}
        {isOffline ? `. ${t('home.now.mayHaveChanged')}` : ''}
      </span>
    </p>
  )
}

/** An official deadline is never cut off. Only a very long alert leaves its end to its own page. */
const WHOLE_BODY = 260

const ACTION_CLASS =
  'chunky mt-3 flex min-h-12 items-center justify-center rounded-2xl px-4 py-2 text-center text-base font-bold text-white no-underline'

/** The one thing worth tapping for this status. */
function StatusAction({
  status,
  place,
  hasBag,
}: {
  status: TownStatus
  place: string
  hasBag: boolean
}) {
  const { t } = useLanguage()
  switch (status.kind) {
    case 'choose':
      return <TownSelect townId="" onChange={setHomeTown} label={t('home.town.label')} isLarge />
    case 'active':
      return (
        <Link
          to={`/map?municipality=${encodeURIComponent(place)}`}
          className={`${ACTION_CLASS} bg-brand-600`}
        >
          {t('home.now.seeMap')}
        </Link>
      )
    case 'alert':
      return (
        <>
          {status.isEmergency && hasBag ? (
            <p className="mt-1.5 text-[0.9375rem] font-bold text-surface-900">
              {t('home.now.bagReady')}
            </p>
          ) : null}
          {/* The strip under a storm leads there too. The room goes to 911, unless words were cut. */}
          {status.signal && status.alert.body.length <= WHOLE_BODY ? null : (
            <Link
              to="/alerts"
              className={`${ACTION_CLASS} bg-surface-900 ${status.signal ? 'short:hidden' : ''}`}
            >
              {t('home.now.viewAlert')}
            </Link>
          )}
        </>
      )
    default:
      return null
  }
}

/** Told to leave, people need a place, somebody to call, and nothing else. */
function WayOutActions({ out }: { out: WayOut }) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  return (
    <>
      <p className="m-0 mt-3 text-base font-bold leading-snug text-surface-900 empty:hidden">
        <IfYouAreThere alert={out.alert} />
      </p>
      {out.to === 'open_place' ? (
        <GoThere townId={townId} />
      ) : (
        <p className="mt-2 text-base font-semibold leading-snug text-surface-900">
          {t('help.askHighGround')}
        </p>
      )}
      <LookAtRoads townId={townId} />
      <EmergencyCalls />
      <IfYouAreNot alert={out.alert} />
      <Link
        to="/alerts"
        className="mt-1 flex min-h-11 items-center justify-center font-bold text-surface-900 underline"
      >
        {t('home.now.viewAlert')}
      </Link>
    </>
  )
}

function BubbleText({
  status,
  body,
  warning,
  out,
}: {
  status: TownStatus
  body: string | undefined
  warning: string | undefined
  out: WayOut | null
}) {
  const { t } = useLanguage()
  return (
    <>
      {out?.to === 'high_ground' ? (
        <p className="m-0 mt-1.5 text-xl font-bold leading-tight text-surface-900">
          {t('alerts.highGroundNow')}
        </p>
      ) : null}
      {body ? (
        <p
          className={`mt-1.5 text-[0.9375rem] leading-snug text-surface-700 ${
            body.length > WHOLE_BODY ? 'line-clamp-6' : ''
          } ${status.kind === 'alert' && status.signal ? 'short:line-clamp-2' : ''}`}
        >
          {body}
        </p>
      ) : null}
      {warning ? (
        <p className="m-0 mt-1 text-[0.9375rem] font-bold leading-snug text-surface-900">
          {warning}
        </p>
      ) : null}
    </>
  )
}

function StatusBubble({
  status,
  place,
  now,
  checkedAt,
  hasBag,
  out,
}: {
  status: TownStatus
  place: string
  now: number
  checkedAt: number | null
  hasBag: boolean
  out: WayOut | null
}) {
  const { t } = useLanguage()
  const townId = useHomeTown()
  const { title, body, warning } = statusMessage(status, { place, now, checkedAt }, t)
  return (
    <div
      role="status"
      data-status={status.kind}
      className="relative mx-4 mt-3 rounded-[26px] bg-white px-5 pb-4 pt-3.5 large:mx-2 large:px-3.5"
    >
      <Eyebrow status={status} now={now} />
      <h1 className="m-0 mt-1 font-display text-[min(1.6875rem,8vw)] font-extrabold leading-[1.08] text-surface-900 short:text-[min(1.5rem,8vw)] large:!text-[10vw]">
        {status.kind === 'alert' ? <AlertTitle alert={status.alert} townId={townId} /> : title}
      </h1>
      {status.kind === 'alert' ? (
        <AlertFactLines alert={status.alert} className="mt-1 text-base" />
      ) : null}
      <BubbleText status={status} body={body} warning={warning} out={out} />
      {out ? (
        <WayOutActions out={out} />
      ) : (
        <>
          <LookAtRoads townId={townId} />
          <StatusAction status={status} place={place} hasBag={hasBag} />
        </>
      )}
      {status.kind === 'alert' ? <OtherAlerts alerts={status.others} /> : null}
      {'alertElsewhere' in status && status.alertElsewhere ? (
        <div className="mt-3 overflow-hidden rounded-2xl">
          <AlertElsewhere alert={status.alertElsewhere} />
        </div>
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

const BANTAY = 'block h-[150px] w-auto'
/** Under the bubble. The picture makes room for the way out. */
const GROUND = 'mt-3 min-h-[190px] short:mt-1 short:min-h-[104px] large:min-h-0 large:pt-4'
const LOW_GROUND = 'mt-1 min-h-[72px]'

/** Tap Bantay and he hops. Only on calm days; otherwise he is on duty. */
function PettableBantay({
  mood,
  isCalm,
  isSmall,
  sky,
  hasBag,
}: {
  mood: BantayMood
  isCalm: boolean
  isSmall: boolean
  sky: Sky
  hasBag: boolean
}) {
  const { t } = useLanguage()
  const haptics = useHaptics()
  const [pets, setPets] = useState(0)
  const size = isSmall
    ? 'block h-16 w-auto'
    : `${BANTAY} ${mood === 'alarm' ? 'short:h-24' : 'short:h-[120px]'}`

  if (!isCalm) {
    return <Bantay mood={mood} className={size} sky={sky} hasBag={hasBag} />
  }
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
        <Bantay mood={mood} className={size} sky={sky} />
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

/** The real go-bag, filling up as items are ticked. Jumps to the checklist. */
function BagOnTheHill({ packed }: { packed: GoBag['packed'] }) {
  const { t } = useLanguage()
  return (
    <button
      type="button"
      aria-label={t('home.scene.bag', { count: packed.length, total: GO_BAG_ITEMS.length })}
      onClick={() => {
        document.getElementById(GO_BAG_SECTION_ID)?.scrollIntoView({ block: 'center' })
      }}
      className="-mr-3 mb-1 border-0 bg-transparent p-0"
    >
      <Backpack packed={packed} className="block h-[76px] w-auto short:h-14" />
    </button>
  )
}

/** Who stands under the bubble: the pins of today, the bag, and Bantay himself. */
function OnTheGround({
  active,
  place,
  packed,
  isCalm,
  ...bantay
}: {
  active: Extract<TownStatus, { kind: 'active' }>['incidents']
  place: string
  packed: GoBag['packed']
  mood: BantayMood
  isCalm: boolean
  isSmall: boolean
  sky: Sky
}) {
  const hasBag = packed.length > 0
  return (
    <div className={`flex items-end justify-end pr-4 ${bantay.isSmall ? LOW_GROUND : GROUND}`}>
      {active.length > 0 ? <LivePins incidents={active} place={place} /> : null}
      {isCalm && hasBag ? <BagOnTheHill packed={packed} /> : null}
      <div className="shrink-0 large:hidden">
        <PettableBantay {...bantay} isCalm={isCalm} hasBag={hasBag} />
      </div>
    </div>
  )
}

function TopRow({ townId, children }: { townId: string | undefined; children: ReactNode }) {
  const { t } = useLanguage()
  return (
    <div
      className="flex items-center justify-between gap-2 px-4 large:flex-wrap"
      style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
    >
      {townId ? (
        <TownSelect townId={townId} onChange={setHomeTown} label={t('home.town.label')} />
      ) : (
        <span />
      )}
      <div className="flex shrink-0 gap-2">{children}</div>
    </div>
  )
}

export function TownStatusScene({
  now,
  checkedAt,
  status,
  townId,
  unreadAlertCount,
  packed,
  gifts,
  out,
}: {
  now: number
  checkedAt: number | null
  status: TownStatus
  townId: string | undefined
  unreadAlertCount: number
  packed: GoBag['packed']
  gifts: readonly TownGift[]
  out: WayOut | null
}) {
  usePageTitle('')
  const isRoadShut = useIsRoadShut(townId)
  const isCalm = isCalmStatus(status) && !isRoadShut
  const sky = skyFor(status, now)
  const place = MUNICIPALITY_LABELS[townId ?? ''] ?? ''
  const hasBag = packed.length > 0
  const active = status.kind === 'active' ? status.incidents : []
  return (
    <>
      <header
        data-testid="town-scene"
        data-calm={isCalm}
        className="relative isolate overflow-hidden"
      >
        <div className="absolute inset-0 -z-10">
          <TownScene
            sky={sky}
            gifts={isCalm ? gifts : []}
            showsDamage
            isFlooded={active.some(({ reportType }) => reportType === 'flood')}
          />
        </div>
        <TopRow townId={townId}>
          <ShareTown status={status} place={place} now={now} checkedAt={checkedAt} />
          <AlertsBell unreadCount={unreadAlertCount} />
        </TopRow>
        <StatusBubble
          status={status}
          place={place}
          now={now}
          checkedAt={checkedAt}
          hasBag={hasBag}
          out={out}
        />
        <OnTheGround
          {...{ active, place, packed, isCalm, sky }}
          mood={moodWith(isRoadShut, status)}
          isSmall={out !== null}
        />
      </header>
      {status.kind === 'alert' && status.signal ? <SignalCaption level={status.signal} /> : null}
    </>
  )
}
