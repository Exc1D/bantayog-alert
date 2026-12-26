import type { ReactNode } from 'react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useOfficialEmergency } from '../hooks/useOfficialEmergency.js'
import { usePageTitle } from '../hooks/usePageTitle.js'
import { Bantay, type BantayMood } from './HomeTab/Bantay.js'
import type { TownGift } from './HomeTab/daily-questions.js'
import { TownLandmark, TownScene, type Sky } from './HomeTab/TownScene.js'

const NO_GIFTS: readonly TownGift[] = []

/** While an official alert covers the home town, every screen shares its sky. */
function useShared({ sky, mood, gifts }: Look): Look {
  const isEmergency = useOfficialEmergency(useHomeTown())
  if (!isEmergency) return { sky, mood, gifts }
  return { sky: 'emergency', mood: mood === 'happy' ? 'alert' : mood, gifts: NO_GIFTS }
}

interface Look {
  sky: Sky
  mood: BantayMood
  gifts: readonly TownGift[]
}

/**
 * The top of every tab: Bantay on his hill, saying one thing in his bubble.
 * Compact puts him beside the bubble, for screens whose content comes first.
 */
export function SceneHeader({
  title,
  sky,
  mood,
  gifts = NO_GIFTS,
  hasBag = false,
  isCompact = false,
  controls,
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
  children?: ReactNode
}) {
  usePageTitle(title)
  const shown = useShared({ sky, mood, gifts })
  return (
    <header
      data-calm={shown.mood === 'happy'}
      className="relative isolate overflow-hidden px-4"
      style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
    >
      <div className="absolute inset-0 -z-10">
        <TownScene sky={shown.sky} gifts={shown.gifts} hasLandmark={!isCompact} />
      </div>
      {controls ? (
        <div className="mb-3 flex items-center justify-between gap-3">
          {isCompact ? <TownLandmark sky={shown.sky} /> : null}
          {controls}
        </div>
      ) : null}
      <div className={isCompact ? 'flex items-end gap-1' : ''}>
        <div
          className={`rounded-[26px] bg-white px-[20px] pb-4 pt-3 text-[0.9375rem] leading-snug text-surface-900 [&_p]:m-0 ${
            isCompact ? 'mb-5 min-w-0 flex-1' : ''
          }`}
        >
          <h1 className="m-0 text-balance font-display text-[min(1.6875rem,8vw)] font-extrabold leading-[1.1]">
            {title}
          </h1>
          {children}
        </div>
        <Bantay
          mood={shown.mood}
          sky={shown.sky}
          hasBag={hasBag}
          className={
            isCompact
              ? 'block h-[124px] w-auto shrink-0'
              : 'ml-auto mt-3 block h-[150px] w-auto short:h-24'
          }
        />
      </div>
    </header>
  )
}
