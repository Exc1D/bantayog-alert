import { stormSky, type Sky } from '@bantayog/shared-ui/sky'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, MapPin } from 'lucide-react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { useLiveReportCount } from '../hooks/useLiveReports.js'
import { useTownWatch, type TownWatch } from '../hooks/useTownWatch.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { Bantay, type BantayMood } from '@bantayog/shared-ui/bantay'
import { WatchRow } from './HomeTab/AlertRow.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'
import type { TownGift } from './HomeTab/daily-questions.js'
import { TownLandmark, TownScene } from './HomeTab/TownScene.js'

const NO_GIFTS: readonly TownGift[] = []

const TITLE_CLASS =
  'm-0 text-balance font-display text-[min(1.6875rem,8vw)] font-extrabold leading-[1.1] large:text-[10vw]'

/** Every screen shares the sky of an official alert, here or in the next town, or of live reports. */
function shareSky(
  { sky, mood, gifts }: Look,
  { level, signal }: TownWatch,
  isTownBusy: boolean,
): Look {
  if (level === 'calm') {
    return isTownBusy ? { sky: 'active', mood: 'alert', gifts: NO_GIFTS } : { sky, mood, gifts }
  }
  if (level === 'unknown') {
    return mood === 'happy' ? { sky: 'fog', mood: 'alert', gifts: NO_GIFTS } : { sky, mood, gifts }
  }
  const isEmergency = level === 'emergency' || sky === 'emergency'
  return {
    sky: signal ? stormSky(signal) : isEmergency ? 'emergency' : 'active',
    mood: mood === 'happy' ? 'alert' : mood,
    gifts: NO_GIFTS,
  }
}

interface Look {
  sky: Sky
  mood: BantayMood
  gifts: readonly TownGift[]
}

interface HeaderProps {
  title: string
  shown: Look
  hasBag: boolean
  controls: ReactNode
  children: ReactNode
}

function Backdrop({
  shown,
  isWhole,
  isSlim = false,
  children,
}: {
  shown: Look
  isWhole: boolean
  isSlim?: boolean
  children: ReactNode
}) {
  return (
    <header
      data-calm={shown.mood === 'happy'}
      className="relative isolate overflow-hidden px-4"
      style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
    >
      {/* A slim strip shows the sea and the far hills, so the sky's colour still tells the status. */}
      <div className={`absolute inset-0 -z-10 ${isSlim ? 'translate-y-[74px]' : ''}`}>
        <TownScene sky={shown.sky} gifts={shown.gifts} hasLandmark={isWhole} />
      </div>
      {children}
    </header>
  )
}

function CompactHeader({
  title,
  shown,
  hasBag,
  controls,
  leading,
  children,
}: HeaderProps & { leading: ReactNode }) {
  return (
    <>
      <Backdrop shown={shown} isWhole={false}>
        {controls ? (
          <div className="mb-3 flex items-center justify-between gap-3 short:mb-1.5">
            <TownLandmark sky={shown.sky} />
            {controls}
          </div>
        ) : null}
        <div className="flex items-end gap-1 large:flex-wrap">
          {leading ? <div className="mb-8 mr-2 short:mb-5 large:mb-0">{leading}</div> : null}
          <div className="mb-5 min-w-0 flex-1 rounded-[26px] bg-white px-[20px] py-3 text-surface-900 short:mb-3 large:basis-full">
            <h1 className={TITLE_CLASS}>{title}</h1>
          </div>
          <Bantay
            mood={shown.mood}
            sky={shown.sky}
            hasBag={hasBag}
            className={`block w-auto shrink-0 large:hidden ${controls ? 'h-[116px] short:h-[84px]' : 'h-[84px]'}`}
          />
        </div>
      </Backdrop>
      {children ? (
        <div className="px-4 pt-4 text-base leading-snug text-surface-900 [&_p]:m-0">
          {children}
        </div>
      ) : null}
    </>
  )
}

/** One line and a small Bantay, for a page whose first screen belongs to its content. */
function SlimHeader({
  title,
  shown,
  leading,
}: Pick<HeaderProps, 'title' | 'shown'> & { leading: ReactNode }) {
  return (
    <Backdrop shown={shown} isWhole={false} isSlim>
      <div className="flex items-end justify-between gap-2">
        {leading ? <div className="mb-3">{leading}</div> : null}
        <h1 className="m-0 mb-3 rounded-[20px] bg-white px-4 py-2 font-display text-[min(1.375rem,7vw)] font-extrabold leading-tight text-surface-900">
          {title}
        </h1>
        <TownLandmark sky={shown.sky} isSmall />
        <Bantay
          mood={shown.mood}
          sky={shown.sky}
          hasBag={false}
          className="block h-[62px] w-auto shrink-0 large:hidden"
        />
      </div>
    </Backdrop>
  )
}

function WholeHeader({ title, shown, hasBag, controls, children }: HeaderProps) {
  return (
    <Backdrop shown={shown} isWhole>
      {controls ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">{controls}</div>
      ) : null}
      <div className="rounded-[26px] bg-white px-[20px] pb-4 pt-3 text-[0.9375rem] leading-snug text-surface-900 [&_p]:m-0">
        <h1 className={TITLE_CLASS}>{title}</h1>
        {children}
      </div>
      <Bantay
        mood={shown.mood}
        sky={shown.sky}
        hasBag={hasBag}
        className="ml-auto mt-3 block h-[150px] w-auto short:h-[92px] large:h-[92px]"
      />
    </Backdrop>
  )
}

/** What the header shows once the news in the watched town has had its say. */
function useLook(look: Look) {
  const homeTown = useHomeTown()
  const watch = useTownWatch(homeTown)
  const seenCount = useLiveReportCount(homeTown)
  // Only a carefree screen needs telling. The others already look serious.
  const liveCount = look.mood === 'happy' && watch.level === 'calm' ? seenCount : 0
  return { shown: shareSky(look, watch, liveCount > 0), watch, homeTown, liveCount }
}

/** The sky is never red or amber without saying why. */
function WhyTheSky({
  watch,
  townId = '',
  liveCount,
}: {
  watch: TownWatch
  townId: string | undefined
  liveCount: number
}) {
  const place = MUNICIPALITY_LABELS[townId]
  if (!watch.title && liveCount === 0) return null
  return (
    // Words under a compact header are a div, and need room below them.
    <div className="[div+&]:mt-4">
      {watch.title ? (
        <WatchRow watch={watch} town={place} />
      ) : (
        <LiveReportsRow count={liveCount} place={place ?? ''} />
      )}
    </div>
  )
}

function LiveReportsRow({ count, place }: { count: number; place: string }) {
  const { t } = useLanguage()
  return (
    <Link
      to="/map"
      className="flex min-h-[52px] items-center gap-2.5 bg-[#FFF1CC] px-3 py-2 text-[0.9375rem] font-bold leading-tight text-surface-900 no-underline"
    >
      <MapPin size={22} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1">
        {t(count === 1 ? 'home.now.activeOne' : 'home.now.activeMany', { count, place })}
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
    </Link>
  )
}

/**
 * The top of every tab: Bantay on his hill, saying one thing in his bubble.
 * Compact puts him beside the title and the words below the picture, for
 * screens whose content comes first.
 */
export function SceneHeader({
  title,
  sky,
  mood,
  gifts = NO_GIFTS,
  hasBag = false,
  isCompact = false,
  isSlim = false,
  controls,
  leading,
  isAlertNamed = true,
  children,
}: {
  title: string
  sky: Sky
  mood: BantayMood
  gifts?: readonly TownGift[]
  hasBag?: boolean
  isCompact?: boolean
  isSlim?: boolean
  /** Sits above the bubble, such as the town pill. */
  controls?: ReactNode
  /** Sits beside the title, so a screen for someone in danger wastes no height. */
  leading?: ReactNode
  /** Off where the page itself shows the alert, or where nothing may distract from a report. */
  isAlertNamed?: boolean
  children?: ReactNode
}) {
  usePageTitle(title)
  const { shown, watch, homeTown, liveCount } = useLook({ sky, mood, gifts })
  if (isSlim) return <SlimHeader title={title} shown={shown} leading={leading} />
  const props = { title, shown, hasBag, controls, children }
  return (
    <>
      {isCompact ? <CompactHeader {...props} leading={leading} /> : <WholeHeader {...props} />}
      {isAlertNamed ? <WhyTheSky watch={watch} townId={homeTown} liveCount={liveCount} /> : null}
    </>
  )
}
