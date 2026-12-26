import type { ReactNode } from 'react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useTownWatch } from '../hooks/useOfficialEmergency.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { Bantay, type BantayMood } from './HomeTab/Bantay.js'
import type { TownGift } from './HomeTab/daily-questions.js'
import { TownLandmark, TownScene, type Sky } from './HomeTab/TownScene.js'

const NO_GIFTS: readonly TownGift[] = []

const TITLE_CLASS =
  'm-0 text-balance font-display text-[min(1.6875rem,8vw)] font-extrabold leading-[1.1]'

/** Every screen shares the sky of an official alert, here or in the next town. */
function useShared({ sky, mood, gifts }: Look): Look {
  const watch = useTownWatch(useHomeTown())
  if (watch === 'calm') return { sky, mood, gifts }
  return {
    sky: watch === 'emergency' || sky === 'emergency' ? 'emergency' : 'active',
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
  children,
}: {
  shown: Look
  isWhole: boolean
  children: ReactNode
}) {
  return (
    <header
      data-calm={shown.mood === 'happy'}
      className="relative isolate overflow-hidden px-4"
      style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
    >
      <div className="absolute inset-0 -z-10">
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
        <div className="flex items-end gap-1">
          {leading ? <div className="mb-8 mr-2 short:mb-5">{leading}</div> : null}
          <div className="mb-5 min-w-0 flex-1 rounded-[26px] bg-white px-[20px] py-3 text-surface-900 short:mb-3">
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

function WholeHeader({ title, shown, hasBag, controls, children }: HeaderProps) {
  return (
    <Backdrop shown={shown} isWhole>
      {controls ? (
        <div className="mb-3 flex items-center justify-between gap-3">{controls}</div>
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
  controls,
  leading,
  children,
}: {
  title: string
  sky: Sky
  mood: BantayMood
  gifts?: readonly TownGift[]
  hasBag?: boolean
  isCompact?: boolean
  /** Sits above the bubble, such as the town pill. */
  controls?: ReactNode
  /** Sits beside the title, so a screen for someone in danger wastes no height. */
  leading?: ReactNode
  children?: ReactNode
}) {
  usePageTitle(title)
  const shown = useShared({ sky, mood, gifts })
  const props = { title, shown, hasBag, controls, children }
  return isCompact ? <CompactHeader {...props} leading={leading} /> : <WholeHeader {...props} />
}
