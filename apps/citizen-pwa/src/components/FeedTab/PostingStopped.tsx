import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Hand } from 'lucide-react'
import type { PostingStop, StopReason } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { dayAndTime } from '../../lib/when-said.js'
import type { MessageKey } from '../../utils/translations.js'

const WHY: Record<StopReason, MessageKey> = {
  untrue: 'feed.stopped.untrue',
  hurtful: 'feed.stopped.hurtful',
  private: 'feed.stopped.private',
  unrelated: 'feed.stopped.unrelated',
}

/** Who stopped their posts, why, and until when. Asking for help is never stopped. */
export function PostingStopped({ stop: { office, why, until } }: { stop: PostingStop }) {
  const { t } = useLanguage()
  const ref = useRef<HTMLDivElement>(null)
  // The button they pressed is gone: show what stands in its place.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'center' })
    ref.current?.focus({ preventScroll: true })
  }, [])
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      className="mt-4 rounded-2xl bg-[#FFE9E3] p-4 text-surface-900"
    >
      <p className="m-0 flex items-start gap-2.5 text-[1.0625rem] font-bold leading-snug">
        <Hand size={22} aria-hidden="true" className="shrink-0 text-danger-600" />
        {t('feed.stopped.title', { office })}
      </p>
      <p className="m-0 mt-2 text-base leading-snug">
        {t(WHY[why])}{' '}
        {until === null
          ? t('feed.stopped.untilAllowed')
          : t('feed.stopped.until', { when: dayAndTime(until) })}
      </p>
      <p className="m-0 mt-2 text-base font-bold leading-snug">{t('feed.stopped.reports')}</p>
      <Link to="/report" className="btn btn--primary btn--full mt-3 no-underline">
        {t('feed.stopped.report')}
      </Link>
    </div>
  )
}
