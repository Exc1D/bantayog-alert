import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Ellipsis, Flag, Hand, LifeBuoy, Map as MapIcon, Share2, UserRound } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useToast } from '../../hooks/useToast.js'
import { shareText } from '../../lib/share-text.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import type { SituationCondition, SituationUpdate } from '../../services/situation-updates.js'
import { CONDITIONS } from './conditions.js'
import { ownWords, type PostGroup } from './group-posts.js'

/** During an official alert one person's "no problem" must not look like an all-clear. */
const ONE_VIEW = { labelKey: 'feed.card.oneView', icon: UserRound, color: '#5B6770' } as const

/** Short words fill the card in big letters, on the colour of what they are about. */
const SHORT_BODY = 110

const ACTION_CLASS =
  'flex min-h-12 flex-1 items-center justify-center gap-2 border-0 bg-transparent px-1 text-[0.9375rem] font-bold leading-tight text-surface-700 no-underline active:bg-surface-100'

/** Flagging sits behind the three dots, where people already look for it. */
function PostMenu({
  title,
  isReporting,
  onReport,
}: {
  title: string
  isReporting: boolean
  onReport: () => void
}) {
  const { t } = useLanguage()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <div className="relative -mr-2 shrink-0 self-start">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={t('feed.more', { title })}
        onClick={() => {
          setIsOpen(!isOpen)
        }}
        className="flex h-11 w-11 items-center justify-center rounded-full border-0 bg-transparent text-surface-700 active:bg-surface-100"
      >
        <Ellipsis size={24} aria-hidden="true" />
      </button>
      {isOpen ? (
        <button
          type="button"
          onClick={() => {
            setIsOpen(false)
            onReport()
          }}
          disabled={isReporting}
          aria-label={t('feed.card.reportAria', { title })}
          className="absolute right-0 top-11 z-float flex min-h-12 items-center gap-2 whitespace-nowrap rounded-2xl border-2 border-solid border-surface-200 bg-white px-4 text-base font-bold text-surface-900 shadow-lg"
        >
          <Flag size={18} aria-hidden="true" />
          {t('feed.card.report')}
        </button>
      ) : null}
    </div>
  )
}

interface Presentation {
  icon: (typeof CONDITIONS)[SituationCondition]['icon']
  color: string
  label: string
}

function BigWords({
  shown: { icon: Icon, color, label },
  words,
}: {
  shown: Presentation
  words: string
}) {
  return (
    <div
      className={`relative mt-3 flex flex-col items-center justify-center overflow-hidden px-6 py-7 text-center text-white ${words ? 'min-h-[210px]' : 'min-h-[120px]'}`}
      style={{ backgroundColor: color }}
    >
      <Icon size={190} className="absolute -bottom-9 -right-7 opacity-15" />
      <p className="relative m-0 whitespace-pre-wrap break-words font-display text-[min(1.75rem,8.5vw)] font-extrabold leading-[1.15]">
        {words || label}
      </p>
      {words ? (
        <p className="relative m-0 mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-bold text-surface-900">
          <span style={{ color }}>
            <Icon size={17} />
          </span>
          {label}
        </p>
      ) : null}
    </div>
  )
}

function LongWords({
  shown: { icon: Icon, color, label },
  words,
}: {
  shown: Presentation
  words: string
}) {
  return (
    <>
      <p className="m-0 whitespace-pre-wrap break-words px-4 pt-3 text-[1.0625rem] leading-relaxed">
        {words}
      </p>
      <p
        className="m-0 mt-3 flex min-h-14 items-center gap-3 px-4 font-display text-xl font-extrabold text-white"
        style={{ backgroundColor: color }}
      >
        <Icon size={26} />
        {label}
      </p>
    </>
  )
}

function Actions({
  update,
  shareWords,
  canAgree,
  onAgree,
}: {
  update: SituationUpdate
  shareWords: string
  canAgree: boolean
  onAgree: () => void
}) {
  const { t } = useLanguage()
  const { toast } = useToast()

  async function share(): Promise<void> {
    const result = await shareText(shareWords)
    if (result === 'copied') toast(t('secret.copied'), 'success')
    if (result === 'failed') toast(t('feed.notice.reportFailed'), 'error')
  }

  return (
    <div className="flex border-t border-surface-200">
      {update.condition === 'needs_help' ? (
        <Link to="/report" className={`${ACTION_CLASS} text-danger-600`}>
          <LifeBuoy size={20} aria-hidden="true" />
          {t('feed.composer.askForHelp')}
        </Link>
      ) : null}
      {canAgree ? (
        <button type="button" onClick={onAgree} className={ACTION_CLASS}>
          <Hand size={20} aria-hidden="true" />
          {t('feed.same')}
        </button>
      ) : null}
      <Link
        to={`/map?municipality=${encodeURIComponent(update.municipalityLabel)}`}
        className={ACTION_CLASS}
      >
        <MapIcon size={20} aria-hidden="true" />
        {t('feed.map')}
      </Link>
      <button type="button" onClick={() => void share()} className={ACTION_CLASS}>
        <Share2 size={20} aria-hidden="true" />
        {t('feed.share')}
      </button>
    </div>
  )
}

/**
 * "No problem here" from a stranger never gets the big letters or the colour:
 * someone could walk home on it.
 */
function QuietWords({ label, words }: { label: string; words: string }) {
  const { t } = useLanguage()
  return (
    <div className="px-4 pb-3 pt-2 text-base leading-snug">
      <p className="m-0 whitespace-pre-wrap break-words">{words || label}</p>
      <p className="m-0 mt-1 font-bold">{t('feed.card.oneViewNote')}</p>
    </div>
  )
}

function Words({
  shown,
  words,
  isQuiet,
}: {
  shown: Presentation
  words: string
  isQuiet: boolean
}) {
  if (isQuiet) return <QuietWords label={shown.label} words={words} />
  if (words.length > SHORT_BODY) return <LongWords shown={shown} words={words} />
  return <BigWords shown={shown} words={words} />
}

function Voices({ group: { voices, barangays }, color }: { group: PostGroup; color: string }) {
  const { t } = useLanguage()
  if (voices < 2) return null
  return (
    <p className="m-0 flex items-center gap-2 px-4 py-2.5 text-sm font-semibold leading-snug">
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
        style={{ backgroundColor: color }}
      >
        <Hand size={14} aria-hidden="true" />
      </span>
      {t(barangays.length > 1 ? 'feed.samePlaces' : 'feed.othersSame', {
        count: voices,
        places: barangays.join(', '),
      })}
    </p>
  )
}

/** One neighbor's post, laid out the way people know from other apps. */
export function FeedCard({
  group,
  isOneTown,
  isEmergency,
  onAgree,
  onReport,
  isReporting,
  position,
  setSize,
}: {
  group: PostGroup
  /** The tab already names the town. */
  isOneTown: boolean
  isEmergency: boolean
  onAgree: () => void
  onReport: () => void
  isReporting: boolean
  position: number
  setSize: number
}) {
  const { t } = useLanguage()
  const update = group.lead
  // A post written by a newer app version can carry a condition this one does not know.
  const known = (CONDITIONS as Partial<typeof CONDITIONS>)[update.condition] ?? CONDITIONS.other
  const isQuiet = update.condition === 'safe'
  const condition = isQuiet
    ? { ...ONE_VIEW, labelKey: isEmergency ? ONE_VIEW.labelKey : known.labelKey }
    : known
  const shown: Presentation = { ...condition, label: t(condition.labelKey) }
  const place = [update.barangayLabel, update.municipalityLabel].filter(Boolean).join(', ')
  const heading = t('feed.card.heading', { condition: shown.label, location: place })
  const createdAgo = compactTimeKey(update.createdAt)
  const headingId = `feed-post-${update.id}`

  return (
    <article
      aria-labelledby={headingId}
      aria-posinset={position}
      aria-setsize={setSize}
      className="bg-white pt-3 text-surface-900"
    >
      <div className="flex items-center gap-3 px-4">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white"
          style={{ backgroundColor: condition.color }}
        >
          <condition.icon size={25} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId} aria-label={heading} className="m-0 text-base font-bold leading-tight">
            {t('feed.neighborIn', {
              place: isOneTown && update.barangayLabel ? update.barangayLabel : place,
            })}
          </h2>
          <p className="m-0 mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm leading-snug text-surface-700">
            {t(createdAgo.key, { count: createdAgo.count })}
            <span aria-hidden="true">·</span>
            <span className="font-bold">{t('feed.card.unverified')}</span>
          </p>
        </div>
        <PostMenu title={heading} isReporting={isReporting} onReport={onReport} />
      </div>
      <Words shown={shown} words={ownWords(update)} isQuiet={isQuiet} />
      <Voices group={group} color={condition.color} />
      <Actions
        update={update}
        shareWords={t('feed.shareText', {
          condition: shown.label,
          place,
          body: update.body,
          link: `${window.location.origin}/feed`,
        })}
        canAgree={update.condition !== 'needs_help' && !(isQuiet && isEmergency)}
        onAgree={onAgree}
      />
    </article>
  )
}
