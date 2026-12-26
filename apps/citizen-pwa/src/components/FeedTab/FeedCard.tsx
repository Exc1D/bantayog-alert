import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Ellipsis, Flag, Hand, LifeBuoy, Map as MapIcon, Share2, UserRound } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useToast } from '../../hooks/useToast.js'
import { shareText } from '../../lib/share-text.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import type { SituationCondition, SituationUpdate } from '../../services/situation-updates.js'
import { CONDITIONS } from './conditions.js'
import { ownWords, type PostGroup } from './group-posts.js'
import type { Agreement } from './useAgree.js'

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

function AgreeButton({ agreement, onAgree }: { agreement: Agreement; onAgree: () => void }) {
  const { t } = useLanguage()
  if (agreement !== 'none') {
    return (
      <p className={`${ACTION_CLASS} m-0 text-brand-600`}>
        <Hand size={20} fill="currentColor" fillOpacity={0.25} aria-hidden="true" />
        {t('feed.sameDone')}
      </p>
    )
  }
  return (
    <button type="button" onClick={onAgree} className={ACTION_CLASS}>
      <Hand size={20} aria-hidden="true" />
      {t('feed.same')}
    </button>
  )
}

/** One tap told the town something: a moment to take it back. */
function UndoBar({ condition, onUndo }: { condition: string; onUndo: () => void }) {
  const { t } = useLanguage()
  return (
    <div className="flex min-h-12 items-center gap-3 bg-brand-100 pl-4 pr-1.5 text-[0.9375rem] leading-snug">
      <p role="status" className="m-0 min-w-0 flex-1">
        {t('feed.agreeing', { condition })}
      </p>
      <button
        type="button"
        onClick={onUndo}
        className="min-h-11 rounded-xl border-0 bg-transparent px-3 text-base font-bold text-brand-600 underline underline-offset-4"
      >
        {t('feed.undo')}
      </button>
    </div>
  )
}

function Actions({
  update,
  pinId,
  shareWords,
  children,
}: {
  update: SituationUpdate
  pinId: string | undefined
  shareWords: string
  children: ReactNode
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
      {children}
      {/* Neighbors' posts are not on the map, so this only opens a checked report of the same thing. */}
      {pinId ? (
        <Link
          to={`/map?municipality=${encodeURIComponent(update.municipalityLabel)}&pin=${encodeURIComponent(pinId)}`}
          className={ACTION_CLASS}
        >
          <MapIcon size={20} aria-hidden="true" />
          {t('feed.map')}
        </Link>
      ) : null}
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

/** How many report the same thing. Not "say this": the words above are one person's. */
function Voices({
  group: { lead, voices, barangays, latestAt },
  shown: { color, label },
}: {
  group: PostGroup
  shown: Presentation
}) {
  const { t } = useLanguage()
  if (voices < 2) return null
  const latest = compactTimeKey(latestAt)
  const details = [
    barangays.join(', '),
    latestAt > lead.createdAt
      ? t('feed.latest', { time: t(latest.key, { count: latest.count }) })
      : '',
  ]
  return (
    <div className="flex items-center gap-2.5 px-4 py-2.5 text-sm leading-snug">
      <span
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white"
        style={{ backgroundColor: color }}
      >
        <Hand size={16} aria-hidden="true" />
      </span>
      <p className="m-0">
        <span className="block font-bold">
          {t('feed.voices', { count: voices, condition: label })}
        </span>
        {details.filter(Boolean).join(' · ')}
      </p>
    </div>
  )
}

function presentationOf(condition: SituationCondition, isEmergency: boolean) {
  // A post written by a newer app version can carry a condition this one does not know.
  const known = (CONDITIONS as Partial<typeof CONDITIONS>)[condition] ?? CONDITIONS.other
  if (condition !== 'safe') return known
  return { ...ONE_VIEW, labelKey: isEmergency ? ONE_VIEW.labelKey : known.labelKey }
}

/** One neighbor's post, laid out the way people know from other apps. */
export function FeedCard({
  group,
  isOneTown,
  isEmergency,
  pinId,
  agreement,
  onAgree,
  onUndo,
  onReport,
  isReporting,
  position,
  setSize,
}: {
  group: PostGroup
  /** The tab already names the town. */
  isOneTown: boolean
  isEmergency: boolean
  /** A checked report of the same thing in the same barangay. */
  pinId: string | undefined
  /** Absent on my own post, and where agreeing makes no sense. */
  agreement: Agreement | null
  onAgree: () => void
  onUndo: () => void
  onReport: () => void
  isReporting: boolean
  position: number
  setSize: number
}) {
  const { t } = useLanguage()
  const update = group.lead
  const isQuiet = update.condition === 'safe'
  const condition = presentationOf(update.condition, isEmergency)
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
      <Voices group={group} shown={shown} />
      {agreement === 'undoable' ? <UndoBar condition={shown.label} onUndo={onUndo} /> : null}
      <Actions
        update={update}
        pinId={pinId}
        shareWords={t('feed.shareText', {
          condition: shown.label,
          place,
          body: update.body,
          link: `${window.location.origin}/feed`,
        })}
      >
        {agreement && !(isQuiet && isEmergency) ? (
          <AgreeButton agreement={agreement} onAgree={onAgree} />
        ) : null}
      </Actions>
    </article>
  )
}
