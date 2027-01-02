import { useState, type ReactNode } from 'react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { ErrorNote } from '../ErrorNote.js'
import type { Flagging } from './useFlag.js'

const LINK_CLASS =
  'min-h-11 border-0 bg-transparent px-0 text-left text-base font-bold text-brand-600 underline underline-offset-4'

/** At very large text it would stand below the screen, and look as if nothing happened. */
const intoView = (note: HTMLDivElement | null) => {
  note?.scrollIntoView({ block: 'nearest' })
}

/** What became of a flag, on the post itself: that is where they look. */
export function FlagLine({ flagging, onTryAgain }: { flagging: Flagging; onTryAgain: () => void }) {
  const { t } = useLanguage()
  if (flagging === 'none') return null
  if (flagging === 'failed') {
    return (
      <div ref={intoView} className="px-4 pt-3">
        <ErrorNote message="feed.flag.failed" />
        <button type="button" onClick={onTryAgain} className={LINK_CLASS}>
          {t('common.tryAgain')}
        </button>
      </div>
    )
  }
  return (
    <p role="status" className="m-0 px-4 pt-2 text-base font-bold leading-snug text-surface-900">
      {t(flagging === 'done' ? 'feed.flag.done' : 'common.sending')}
    </p>
  )
}

/** An insult or somebody's number stops shouting at whoever flagged it. Others still see it. */
export function FoldOnceFlagged({
  flagging,
  position,
  setSize,
  children,
}: {
  flagging: Flagging
  position: number
  setSize: number
  children: ReactNode
}) {
  const { t } = useLanguage()
  const [isShown, setIsShown] = useState(false)
  if (flagging !== 'done' || isShown) return children
  return (
    <article
      aria-label={t('feed.flag.already')}
      aria-posinset={position}
      aria-setsize={setSize}
      className="flex flex-wrap items-center gap-x-4 bg-white px-4 py-2 text-surface-900"
    >
      <p role="status" className="m-0 min-w-0 flex-1 basis-52 text-base font-bold leading-snug">
        {t('feed.flag.done')}
      </p>
      <button
        type="button"
        onClick={() => {
          setIsShown(true)
        }}
        className={LINK_CLASS}
      >
        {t('feed.flag.show')}
      </button>
    </article>
  )
}
