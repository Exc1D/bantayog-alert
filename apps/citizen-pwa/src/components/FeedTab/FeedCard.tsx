import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Ellipsis, Flag, Hand, LifeBuoy, Map as MapIcon, UserRound } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import { dayAndTime } from '../../lib/when-said.js'
import type { SituationCondition, SituationUpdate } from '../../services/situation-updates.js'
import { ACTION_CLASS } from './action-class.js'
import { CONDITIONS } from './conditions.js'
import { isUntrue, ownWords, type PostGroup } from './group-posts.js'
import { TrueStrip } from './Official.js'
import { FlagLine } from './FlagLine.js'
import { ShareButton } from './ShareButton.js'
import { Untrue } from './Untrue.js'
import type { Agreement } from './useAgree.js'
import type { Flagging } from './useFlag.js'

/** During an official alert one person's "no problem" must not look like an all-clear. */
const ONE_VIEW = { labelKey: 'feed.card.oneView', icon: UserRound, color: '#5B6770' } as const

/** Short words fill the card in big letters, on the colour of what they are about. */
const SHORT_BODY = 110

/** Low on the screen it would open behind the tabs at the bottom. */
const intoView = (menu: HTMLButtonElement | null) => {
  menu?.scrollIntoView({ block: 'nearest' })
}

/** Flagging sits behind the three dots, where people already look for it. */
function PostMenu({
  title,
  flagging,
  onReport,
}: {
  title: string
  flagging: Flagging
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
          ref={intoView}
          type="button"
          onClick={() => {
            setIsOpen(false)
            onReport()
          }}
          disabled={flagging === 'sending' || flagging === 'done'}
          aria-label={t(flagging === 'done' ? 'feed.flag.already' : 'feed.card.reportAria', {
            title,
          })}
          className="absolute right-0 top-11 z-float scroll-mb-4 flex min-h-12 w-max max-w-[calc(100vw-32px)] items-center gap-2 rounded-2xl border-2 border-solid border-surface-200 bg-white px-4 text-base font-bold text-surface-900 shadow-lg"
        >
          <Flag size={18} aria-hidden="true" />
          {t(flagging === 'done' ? 'feed.flag.already' : 'feed.card.report')}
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
      <ShareButton words={shareWords} />
    </div>
  )
}

/**
 * "No problem here" from a stranger never gets the big letters or the colour:
 * someone could walk home on it.
 */
function QuietWords({
  label,
  words,
  isChecked,
}: {
  label: string
  words: string
  isChecked: boolean
}) {
  const { t } = useLanguage()
  return (
    <div className="px-4 pb-3 pt-2 text-base leading-snug">
      <p className="m-0 whitespace-pre-wrap break-words">{words || label}</p>
      {isChecked ? null : <p className="m-0 mt-1 font-bold">{t('feed.card.oneViewNote')}</p>}
    </div>
  )
}

function Words({ shown, update }: { shown: Presentation; update: SituationUpdate }) {
  const words = ownWords(update)
  const { verdict } = update
  if (verdict?.isTrue === false) return <Untrue verdict={verdict} rumour={words || shown.label} />
  if (update.condition === 'safe') {
    return <QuietWords label={shown.label} words={words} isChecked={verdict !== undefined} />
  }
  if (words.length > SHORT_BODY) return <LongWords shown={shown} words={words} />
  return <BigWords shown={shown} words={words} />
}

const Verified = ({ update: { verdict } }: { update: SituationUpdate }) =>
  verdict?.isTrue ? <TrueStrip verdict={verdict} /> : null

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

/** What goes along when it is passed on: a rumour never leaves without its correction. */
function useShareWords(
  { body, verdict }: SituationUpdate,
  { condition, place }: { condition: string; place: string },
): string {
  const { t } = useLanguage()
  const about = { condition, place, body, link: `${window.location.origin}/feed` }
  if (!verdict) return t('feed.shareText', about)
  const { isTrue, office, words, at } = verdict
  return t(isTrue ? 'feed.verdict.shareTrue' : 'feed.verdict.shareFalse', {
    ...about,
    office,
    words,
    when: dayAndTime(at),
  })
}

const headingIdOf = ({ id }: SituationUpdate) => `feed-post-${id}`

/** Who wrote it, when, and whether staff have looked at it. */
function CardHead({
  update,
  shown: { icon: Icon, color },
  heading,
  place,
  children,
}: {
  update: SituationUpdate
  shown: Presentation
  heading: string
  place: string
  children: ReactNode
}) {
  const { t } = useLanguage()
  const ago = compactTimeKey(update.createdAt)
  return (
    <div className="flex items-center gap-3 px-4">
      <span
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white large:hidden"
        style={{ backgroundColor: isUntrue(update) ? ONE_VIEW.color : color }}
      >
        <Icon size={25} />
      </span>
      <div className="min-w-0 flex-1">
        <h2
          id={headingIdOf(update)}
          aria-label={heading}
          className="m-0 text-base font-bold leading-tight"
        >
          {t('feed.neighborIn', { place })}
        </h2>
        <p className="m-0 mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm leading-snug text-surface-700">
          {t(ago.key, { count: ago.count })}
          {update.verdict ? null : (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-bold">{t('feed.card.unverified')}</span>
            </>
          )}
        </p>
      </div>
      {children}
    </div>
  )
}

function useHeading(update: SituationUpdate, isEmergency: boolean) {
  const { t } = useLanguage()
  const condition = presentationOf(update.condition, isEmergency)
  const shown: Presentation = { ...condition, label: t(condition.labelKey) }
  const place = [update.barangayLabel, update.municipalityLabel].filter(Boolean).join(', ')
  const heading = t('feed.card.heading', { condition: shown.label, location: place })
  return { shown, place, heading }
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
  flagging,
  onFlagAgain,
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
  flagging: Flagging
  onFlagAgain: () => void
  position: number
  setSize: number
}) {
  const update = group.lead
  const isQuiet = update.condition === 'safe'
  const { shown, place, heading } = useHeading(update, isEmergency)
  const shareWords = useShareWords(update, { condition: shown.label, place })

  return (
    <article
      aria-labelledby={headingIdOf(update)}
      aria-posinset={position}
      aria-setsize={setSize}
      className="bg-white pt-3 text-surface-900"
    >
      <CardHead
        update={update}
        shown={shown}
        heading={heading}
        place={isOneTown && update.barangayLabel ? update.barangayLabel : place}
      >
        <PostMenu title={heading} flagging={flagging} onReport={onReport} />
      </CardHead>
      <FlagLine flagging={flagging} onTryAgain={onFlagAgain} />
      <Verified update={update} />
      <Words shown={shown} update={update} />
      <Voices group={group} shown={shown} />
      {agreement === 'undoable' ? <UndoBar condition={shown.label} onUndo={onUndo} /> : null}
      <Actions update={update} pinId={pinId} shareWords={shareWords}>
        {agreement && !(isQuiet && isEmergency) ? (
          <AgreeButton agreement={agreement} onAgree={onAgree} />
        ) : null}
      </Actions>
    </article>
  )
}
