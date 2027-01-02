import { BadgeCheck, ChevronDown, Landmark, Pin } from 'lucide-react'
import type { Verdict } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import { dayAndTime } from '../../lib/when-said.js'
import type { SituationUpdate } from '../../services/situation-updates.js'
import { ShareButton } from './ShareButton.js'

/** Few enough to read before the neighbors' posts. The others are one tap away. */
const MAX_OPEN = 3
/** As on a neighbor's card: short words in big letters. */
const SHORT_BODY = 110

function OfficePost({ post }: { post: SituationUpdate & { office: string } }) {
  const { t } = useLanguage()
  const { office, body } = post
  const ago = compactTimeKey(post.createdAt)
  const headingId = `office-post-${post.id}`
  const isShort = body.length <= SHORT_BODY
  return (
    <article aria-labelledby={headingId} className="bg-white pt-3 text-surface-900">
      <div className="flex items-center gap-3 px-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white large:hidden">
          <Landmark size={25} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="m-0 break-words text-base font-bold leading-tight">
            {office}{' '}
            <BadgeCheck
              size={20}
              aria-hidden="true"
              className="inline-block align-text-bottom text-brand-600"
            />
          </h3>
          <p className="m-0 mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm leading-snug text-surface-700">
            <span className="font-bold text-brand-600">{t('feed.official.badge')}</span>
            <span aria-hidden="true">·</span>
            {t(ago.key, { count: ago.count })}
            {post.isPinned ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Pin size={14} aria-hidden="true" className="shrink-0" />
                  {t('feed.official.kept')}
                </span>
              </>
            ) : null}
          </p>
        </div>
      </div>
      {isShort ? (
        <p className="m-0 mt-3 whitespace-pre-wrap break-words bg-brand-600 px-6 py-7 font-display text-[min(1.625rem,8vw)] font-extrabold leading-tight text-white">
          {body}
        </p>
      ) : (
        <p className="m-0 whitespace-pre-wrap break-words px-4 pb-4 pt-3 text-[1.0625rem] leading-relaxed">
          {body}
        </p>
      )}
      <div className="flex border-t border-surface-200">
        <ShareButton
          words={t('feed.official.share', {
            office,
            when: dayAndTime(post.createdAt),
            body,
            link: `${window.location.origin}/feed`,
          })}
        />
      </div>
    </article>
  )
}

const isFromOffice = (post: SituationUpdate): post is SituationUpdate & { office: string } =>
  post.office !== undefined

/** What the office itself posted: apart from the neighbors' posts, and before them. */
export function OfficePosts({ posts }: { posts: readonly SituationUpdate[] }) {
  const { t } = useLanguage()
  const cards = posts.filter(isFromOffice).map((post) => <OfficePost key={post.id} post={post} />)
  if (cards.length === 0) return null
  const more = cards.slice(MAX_OPEN)
  return (
    <section aria-label={t('feed.official')} className="grid grid-cols-1 gap-2">
      <h2 className="sr-only">{t('feed.official')}</h2>
      {cards.slice(0, MAX_OPEN)}
      {more.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 bg-white px-4 text-base font-bold text-surface-900 [&::-webkit-details-marker]:hidden">
            {t('feed.official.more', { count: more.length })}
            <ChevronDown
              size={22}
              aria-hidden="true"
              className="shrink-0 transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="mt-2 grid grid-cols-1 gap-2">{more}</div>
        </details>
      ) : null}
    </section>
  )
}

/** The office looked, and it is so. What is not true has its own card: see `Untrue`. */
export function TrueStrip({ verdict: { office, words, at } }: { verdict: Verdict }) {
  const { t } = useLanguage()
  const ago = compactTimeKey(at)
  return (
    <div className="mt-3 flex items-start gap-3 bg-brand-100 px-4 py-3 leading-snug">
      <BadgeCheck size={26} aria-hidden="true" className="shrink-0 text-brand-600" />
      <div className="min-w-0">
        <p className="m-0 text-[1.0625rem] font-bold">
          {t('feed.verdict.true', { office })},{' '}
          <span className="text-base font-normal">{t(ago.key, { count: ago.count })}</span>
        </p>
        {words ? (
          <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-base">{words}</p>
        ) : null}
      </div>
    </div>
  )
}
