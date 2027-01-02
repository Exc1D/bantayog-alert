import { Link } from 'react-router-dom'
import { Hand } from 'lucide-react'
import type { PostingStop, StopReason } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

const WHY: Record<StopReason, MessageKey> = {
  untrue: 'feed.stopped.untrue',
  hurtful: 'feed.stopped.hurtful',
  unrelated: 'feed.stopped.unrelated',
}

const WHEN = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/** Who stopped their posts, why, and until when. Asking for help is never stopped. */
export function PostingStopped({ stop: { office, why, until } }: { stop: PostingStop }) {
  const { t } = useLanguage()
  return (
    <div role="alert" className="mt-4 rounded-2xl bg-[#FFE9E3] p-4 text-surface-900">
      <p className="m-0 flex items-start gap-2.5 text-[1.0625rem] font-bold leading-snug">
        <Hand size={22} aria-hidden="true" className="shrink-0 text-danger-600" />
        {t('feed.stopped.title', { office })}
      </p>
      <p className="m-0 mt-2 text-base leading-snug">
        {t(WHY[why])}{' '}
        {until === null
          ? t('feed.stopped.untilAllowed')
          : t('feed.stopped.until', { when: WHEN.format(until) })}
      </p>
      <p className="m-0 mt-2 text-base font-bold leading-snug">{t('feed.stopped.reports')}</p>
      <Link to="/report" className="btn btn--secondary btn--full mt-3 no-underline">
        {t('feed.stopped.report')}
      </Link>
    </div>
  )
}
