import type { ReactNode } from 'react'
import { Bantay, type BantayMood } from './HomeTab/Bantay.js'
import type { TownGift } from './HomeTab/daily-questions.js'
import { TownScene, type Sky } from './HomeTab/TownScene.js'

const NO_GIFTS: readonly TownGift[] = []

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
  return (
    <header
      data-calm={mood === 'happy'}
      className="relative isolate overflow-hidden px-4"
      style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
    >
      <div className="absolute inset-0 -z-10">
        <TownScene sky={sky} gifts={gifts} />
      </div>
      {controls ? (
        <div className="mb-3 flex items-center justify-between gap-3">{controls}</div>
      ) : null}
      <div className={isCompact ? 'flex items-end gap-1' : ''}>
        <div
          className={`rounded-[26px] bg-white px-5 pb-4 pt-3 text-[15px] leading-snug text-surface-900 [&_p]:m-0 ${
            isCompact ? 'mb-5 min-w-0 flex-1' : ''
          }`}
        >
          <h1 className="m-0 text-balance font-display text-[27px] font-extrabold leading-[1.1]">
            {title}
          </h1>
          {children}
        </div>
        <Bantay
          mood={mood}
          isNight={sky === 'night'}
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
