import { Flag, MapPin, UserRound } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import type { SituationUpdate } from '../../services/situation-updates.js'
import { CONDITIONS } from './conditions.js'

/** During an official alert one person's "no problem" must not look like an all-clear. */
const ONE_VIEW = { labelKey: 'feed.card.oneView', icon: UserRound, color: '#50677A' } as const

export function FeedCard({
  update,
  isEmergency,
  onReport,
  isReporting,
  position,
  setSize,
}: {
  update: SituationUpdate
  isEmergency: boolean
  onReport: () => void
  isReporting: boolean
  position: number
  setSize: number
}) {
  const { t } = useLanguage()
  // A post written by a newer app version can carry a condition this one does not know.
  const known = (CONDITIONS as Partial<typeof CONDITIONS>)[update.condition] ?? CONDITIONS.other
  const condition = isEmergency && update.condition === 'safe' ? ONE_VIEW : known
  const place = [update.barangayLabel, update.municipalityLabel].filter(Boolean).join(', ')
  const heading = t('feed.card.heading', { condition: t(condition.labelKey), location: place })
  const createdAgo = compactTimeKey(update.createdAt)
  const headingId = `feed-post-${update.id}`

  return (
    <article
      aria-labelledby={headingId}
      aria-posinset={position}
      aria-setsize={setSize}
      className={`rounded-3xl p-4 text-surface-900 ${
        update.condition === 'needs_help' ? 'bg-[#FFE9E3]' : 'bg-surface-100'
      }`}
    >
      <div className="flex items-center gap-3">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
          style={{ backgroundColor: condition.color }}
        >
          <condition.icon size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2
              id={headingId}
              aria-label={heading}
              className="m-0 font-display text-xl font-extrabold leading-tight"
            >
              {t(condition.labelKey)}
            </h2>
            <span className="rounded-full bg-[#D5DEDD] px-2.5 py-0.5 text-[0.8125rem] font-bold">
              {t('feed.card.unverified')}
            </span>
          </div>
          <p className="m-0 flex items-start gap-1 text-sm font-semibold leading-snug">
            <MapPin size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
            {place}
          </p>
        </div>
      </div>
      <p className="m-0 mt-3 whitespace-pre-wrap break-words text-base leading-relaxed">
        {update.body}
      </p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className="text-sm text-surface-700">
          {t(createdAgo.key, { count: createdAgo.count })}
        </span>
        <button
          type="button"
          onClick={onReport}
          disabled={isReporting}
          aria-label={t('feed.card.reportAria', { title: heading })}
          className="-mr-2 inline-flex min-h-11 items-center gap-1.5 border-0 bg-transparent px-2 text-sm font-semibold text-surface-700"
        >
          <Flag size={15} aria-hidden="true" />
          {t(isReporting ? 'feed.card.reporting' : 'feed.card.report')}
        </button>
      </div>
    </article>
  )
}
