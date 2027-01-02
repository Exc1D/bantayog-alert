import { skyForHour, type Sky } from '@bantayog/shared-ui/sky'
import { WHOLE_PROVINCE, type FlagReason } from '@bantayog/shared-validators'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronDown } from 'lucide-react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useNow } from '../hooks/useNow.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { useMe } from '../hooks/useMe.js'
import { useTownWatch, type TownWatch } from '../hooks/useTownWatch.js'
import { useOnlineStatus } from '../hooks/useOnlineStatus.js'
import { usePublicIncidents } from '../hooks/usePublicIncidents.js'
import { useSituationUpdates } from '../hooks/useSituationUpdates.js'
import { hasFirebaseConfig } from '../services/firebase.js'
import { reportSituationUpdate, type SituationUpdate } from '../services/situation-updates.js'
import type { MessageKey } from '../utils/translations.js'
import { Composer } from './FeedTab/Composer.js'
import { CONDITIONS, isTrouble } from './FeedTab/conditions.js'
import { ComposerBar } from './FeedTab/ComposerBar.js'
import { AccountSheet } from './FeedTab/AccountSheet.js'
import { FlagSheet } from './FeedTab/FlagSheet.js'
import { Stories } from './FeedTab/Stories.js'
import { FeedCard } from './FeedTab/FeedCard.js'
import { canAgreeWith, groupPosts, isUntrue, newsAt } from './FeedTab/group-posts.js'
import { OfficePosts } from './FeedTab/Official.js'
import { useAgree, type Agreement } from './FeedTab/useAgree.js'
import { TownToday } from './FeedTab/TownToday.js'
import { ErrorNote } from './ErrorNote.js'
import type { BantayMood } from '@bantayog/shared-ui/bantay'
import { DoneThisWeek } from './HomeTab/HappeningList.js'
import { WatchRow } from './HomeTab/AlertRow.js'
import { isActiveIncident } from './HomeTab/town-status.js'
import type { PublicIncident } from './MapTab/types.js'
import { SceneHeader } from './SceneHeader.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'
import { TownSelect } from './TownSelect.js'

const FEED_WINDOW_MS = 24 * 60 * 60 * 1000
const MAX_ELSEWHERE = 3

type FeedState = 'loading' | 'failed' | 'quiet' | 'trouble'

function feedStateFor(
  updates: SituationUpdate[],
  isLoading: boolean,
  hasFailed: boolean,
): FeedState {
  const hasTrouble = updates.some((post) => isTrouble(post.condition) && !isUntrue(post))
  if (hasTrouble) return 'trouble'
  if (isLoading) return 'loading'
  return hasFailed ? 'failed' : 'quiet'
}

const MOODS: Record<FeedState, BantayMood> = {
  loading: 'alert',
  failed: 'lost',
  quiet: 'happy',
  trouble: 'alert',
}

function skyFor(state: FeedState, now: number): Sky {
  if (state === 'failed') return 'fog'
  if (state === 'trouble') return 'active'
  return skyForHour(new Date(now).getHours())
}

const STATUS_CLASS = 'm-0 bg-white px-4 py-2.5 text-base leading-snug text-surface-900'

function FeedFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useLanguage()
  return (
    <div role="alert" className={STATUS_CLASS}>
      <p className="m-0 font-bold">{t('feed.error')}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-1 min-h-11 border-0 bg-transparent p-0 text-base font-bold text-brand-600 underline underline-offset-4"
      >
        {t('common.tryAgain')}
      </button>
    </div>
  )
}

function MaybeOld() {
  const { t } = useLanguage()
  return (
    <p role="status" className={STATUS_CLASS}>
      {t('home.now.stale')}
    </p>
  )
}

/** Only what the posts cannot say themselves: none yet, not loaded, or maybe old. */
function FeedStatus({
  isEmpty,
  place,
  isLoading,
  hasFailed,
  isOnline,
  onRetry,
}: {
  isEmpty: boolean
  place: string
  isLoading: boolean
  hasFailed: boolean
  isOnline: boolean
  onRetry: () => void
}) {
  const { t } = useLanguage()
  const isMaybeOld = hasFailed || !isOnline
  if (!isEmpty) return isMaybeOld ? <MaybeOld /> : null
  if (isLoading) {
    return (
      <p role="status" className={STATUS_CLASS}>
        {t('feed.loading')}…
      </p>
    )
  }
  if (hasFailed) return <FeedFailed onRetry={onRetry} />
  return (
    <>
      <p role="status" className={STATUS_CLASS}>
        {t('feed.none', { place })}
      </p>
      {isMaybeOld ? <MaybeOld /> : null}
    </>
  )
}

interface PostProps {
  updates: readonly SituationUpdate[]
  isEmergency: boolean
  myUid: string | null
  incidents: readonly PublicIncident[]
  reportingId: string | null
  onReport: (update: SituationUpdate) => void
  agreementWith: (update: SituationUpdate) => Agreement
  onAgree: (update: SituationUpdate) => void
  onUndo: () => void
  homeTown: string | undefined
  /** Nobody can vouch for a town with an official alert, here or next door. */
  isWatchCalm: boolean
}

/** A checked report of the same hazard in the same barangay, if staff have one. */
function pinFor(
  { condition, municipalityLabel, barangayLabel }: SituationUpdate,
  incidents: readonly PublicIncident[],
): string | undefined {
  const hazardType = (CONDITIONS as Partial<typeof CONDITIONS>)[condition]?.hazardType
  const barangay = barangayLabel?.trim().toLowerCase()
  if (!barangay || !hazardType || hazardType === 'other') return undefined
  return incidents.find(
    (incident) =>
      incident.reportType === hazardType &&
      incident.municipalityLabel === municipalityLabel &&
      incident.barangayId.trim().toLowerCase() === barangay,
  )?.id
}

/** Only a neighbor can say "same here", and no pile of them may look like an all-clear. */
function canSaySame(
  post: SituationUpdate,
  { myUid, homeTown, isWatchCalm, incidents }: PostProps,
): boolean {
  if (!canAgreeWith(post) || post.authorUid === myUid) return false
  if (homeTown && post.municipalityId !== homeTown) return false
  if (post.condition !== 'safe') return true
  return (
    isWatchCalm &&
    !incidents.some(
      (incident) =>
        isActiveIncident(incident) && incident.municipalityLabel === post.municipalityLabel,
    )
  )
}

function PostCards({ isOneTown, ...props }: PostProps & { isOneTown: boolean }) {
  return groupPosts(props.updates).map((group, index, groups) => {
    const { lead } = group
    return (
      <FeedCard
        key={lead.id}
        group={group}
        isOneTown={isOneTown}
        isEmergency={props.isEmergency}
        position={index + 1}
        setSize={groups.length}
        isReporting={props.reportingId === lead.id}
        pinId={pinFor(lead, props.incidents)}
        agreement={canSaySame(lead, props) ? props.agreementWith(lead) : null}
        onAgree={() => {
          props.onAgree(lead)
        }}
        onUndo={props.onUndo}
        onReport={() => {
          props.onReport(lead)
        }}
      />
    )
  })
}

/**
 * In an official emergency, trouble comes first and posts that see none are
 * folded away: one person's dry street must not look like an all-clear.
 */
function Posts({ updates, isOneTown, ...rest }: PostProps & { isOneTown: boolean }) {
  const { t } = useLanguage()
  const folded = rest.isEmergency ? updates.filter(({ condition }) => condition === 'safe') : []
  const shown = updates.filter((update) => !folded.includes(update))
  return (
    <>
      <div role="feed" aria-label={t('feed.feedAria')} className="grid grid-cols-1 gap-2">
        <PostCards updates={shown} isOneTown={isOneTown} {...rest} />
      </div>
      {folded.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 bg-white px-4 text-base font-bold text-surface-900 [&::-webkit-details-marker]:hidden">
            {t('feed.oneViewsShow', { count: folded.length })}
            <ChevronDown
              size={22}
              aria-hidden="true"
              className="shrink-0 transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="mt-2 grid grid-cols-1 gap-2">
            <PostCards updates={folded} isOneTown={isOneTown} {...rest} />
          </div>
        </details>
      ) : null}
      {/* A feed with an end: people come to know, not to scroll. */}
      <p className="m-0 flex items-center justify-center gap-2 bg-white px-4 py-5 text-center text-[0.9375rem] font-semibold text-surface-900">
        <CheckCircle2 size={20} aria-hidden="true" className="shrink-0 text-brand-600" />
        {t('feed.end')}
      </p>
    </>
  )
}

/** Most days nobody posts. Then the page shows what got done here, and what is up next door. */
function QuietDay({
  elsewhere,
  place,
  now,
  ...rest
}: Omit<PostProps, 'updates'> & {
  elsewhere: readonly SituationUpdate[]
  place: string
  now: number
}) {
  const { t } = useLanguage()
  const done = rest.incidents.filter((incident) => !isActiveIncident(incident))
  return (
    <>
      {done.length > 0 ? (
        <div className="bg-white px-4 py-4">
          <DoneThisWeek incidents={done} now={now} place={place} />
        </div>
      ) : null}
      {elsewhere.length > 0 ? (
        <section aria-labelledby="feed-elsewhere" className="grid grid-cols-1 gap-2">
          <h2
            id="feed-elsewhere"
            className="m-0 bg-white px-4 py-3 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900"
          >
            {t('feed.elsewhere')}
          </h2>
          <PostCards updates={elsewhere} isOneTown={false} {...rest} />
        </section>
      ) : null}
    </>
  )
}

/** My town or everyone, one tap apart. */
function TownTabs({
  townId,
  homeTown,
  onChange,
}: {
  townId: string
  homeTown: string | undefined
  onChange: (townId: string) => void
}) {
  const { t } = useLanguage()
  const mine = townId || homeTown
  const tabs = [
    ...(mine ? [{ id: mine, label: MUNICIPALITY_LABELS[mine] ?? mine }] : []),
    { id: '', label: t('town.all') },
  ]
  return (
    <div className="mb-px flex bg-white">
      {tabs.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={townId === id}
          onClick={() => {
            onChange(id)
          }}
          className={`min-h-12 flex-1 border-0 border-b-4 border-solid bg-transparent px-2 text-base font-bold ${
            townId === id
              ? 'border-brand-600 text-brand-600'
              : 'border-transparent text-surface-700'
          }`}
        >
          {label}
        </button>
      ))}
      <div className="flex items-center border-l border-surface-200">
        <TownSelect
          townId={townId}
          onChange={onChange}
          label={t('feed.filterAria')}
          allLabel={t('town.all')}
          isIcon
        />
      </div>
    </div>
  )
}

/** What staff say beats what a neighbor says. */
function OfficialRow({
  watch,
  town,
  isEmpty,
}: {
  watch: TownWatch
  town: string
  isEmpty: boolean
}) {
  const { t } = useLanguage()
  if (!watch.title) return null
  return (
    <div>
      <WatchRow watch={watch} town={town} />
      {watch.level === 'emergency' && !isEmpty ? (
        <p className="m-0 bg-[#FFE9E3] px-4 pb-3 text-[0.9375rem] leading-snug text-surface-900">
          {t('feed.followOfficial')}
        </p>
      ) : null}
    </div>
  )
}

function FeedNotice({ notice }: { notice: MessageKey | null }) {
  const { t } = useLanguage()
  if (!notice) return null
  if (notice === 'feed.notice.reportFailed') return <ErrorNote message={notice} />
  return (
    <p role="status" className="m-0 bg-brand-100 px-4 py-3 text-base font-bold text-surface-900">
      {t(notice)}{' '}
      {notice === 'feed.account.flag' ? (
        <Link to="/register" className="text-brand-600 underline underline-offset-4">
          {t('register.title')}
        </Link>
      ) : null}
    </p>
  )
}

/**
 * The newest word of the office is always first: it may be "leave now". Then
 * what it keeps at the top. The list already starts with the newest.
 */
function officeOrder([newest, ...others]: SituationUpdate[]): SituationUpdate[] {
  if (!newest) return []
  return [
    newest,
    ...others.filter(({ isPinned }) => isPinned),
    ...others.filter(({ isPinned }) => !isPinned),
  ]
}

/** Posts of the last day, split into the office, the town on screen and everywhere else. */
function useTodaysPosts(town: string, now: number) {
  const { updates, loading, error, retry } = useSituationUpdates()
  const isOfToday = (update: SituationUpdate) => {
    const age = now - newsAt(update)
    return age >= 0 && age <= FEED_WINDOW_MS
  }
  const isHere = ({ municipalityLabel }: SituationUpdate) => !town || municipalityLabel === town
  const today = updates
    .filter((update) => !update.office && isOfToday(update))
    .sort((a, b) => newsAt(b) - newsAt(a))
  return {
    today,
    official: officeOrder(
      updates
        .filter((update) => update.office && (update.isPinned ?? isOfToday(update)))
        .filter((update) => isHere(update) || update.municipalityId === WHOLE_PROVINCE),
    ),
    visible: today.filter(isHere),
    elsewhere: today.filter((update) => !isHere(update)).slice(0, MAX_ELSEWHERE),
    isLoading: loading,
    hasFailed: Boolean(error),
    retry,
  }
}

/** Flagging one post for the moderators. */
function useFlag(onResult: (notice: MessageKey) => void) {
  const [asking, ask] = useState<SituationUpdate | null>(null)
  const [reportingId, setReportingId] = useState<string | null>(null)
  async function flag({ id }: SituationUpdate, why: FlagReason): Promise<void> {
    ask(null)
    if (reportingId) return
    setReportingId(id)
    try {
      await reportSituationUpdate(id, why)
      onResult('feed.notice.reported')
    } catch (err: unknown) {
      console.error('Failed to report situation update', err)
      onResult('feed.notice.reportFailed')
    } finally {
      setReportingId(null)
    }
  }
  return { reportingId, asking, ask, flag }
}

type Condition = SituationUpdate['condition'] | ''

/** The form to post with: closed to a bar until someone wants it. */
function useComposer(onOpen: () => void) {
  const [isOpen, setIsOpen] = useState(false)
  const [startWith, setStartWith] = useState<Condition>('')
  const ref = useRef<HTMLDivElement>(null)
  return {
    ref,
    isOpen,
    startWith,
    open: (condition: Condition) => {
      onOpen()
      setStartWith(condition)
      setIsOpen(true)
      ref.current?.scrollIntoView({ block: 'start' })
    },
    close: () => {
      setStartWith('')
      setIsOpen(false)
    },
  }
}

function ComposerArea({
  composer: { ref, isOpen, startWith, open, close },
  isEmergency,
  ...form
}: {
  composer: ReturnType<typeof useComposer>
  isEmergency: boolean
  townId: string
  isOnline: boolean
  canSaySafe: boolean
  needsAccount: boolean
  onPosted: () => void
}) {
  return (
    <div ref={ref} className="scroll-mt-2">
      {isOpen ? (
        <Composer
          key={startWith}
          {...form}
          isAvailable={hasFirebaseConfig()}
          startWith={startWith}
          onClose={close}
        />
      ) : (
        <ComposerBar isEmergency={isEmergency} onOpen={open} />
      )}
    </div>
  )
}

/** What staff know about the town on screen. */
function useTownReports(town: string, days: number) {
  const { incidents: all, loading, error } = usePublicIncidents({ municipality: town }, days)
  const incidents = all.filter(
    // The last town's reports stay for a moment after the town changes.
    ({ municipalityLabel }) => !town || municipalityLabel === town,
  )
  // Finished work is not news: on a quiet day it has its own list, marked done.
  const active = incidents.filter(isActiveIncident)
  return { incidents, active, isClear: !loading && !error && active.length === 0 }
}

export function FeedTab() {
  const { language, t } = useLanguage()
  const homeTown = useHomeTown()
  const [townId, setTownId] = useState(homeTown ?? '')
  const [agreeing, setAgreeing] = useState<SituationUpdate | null>(null)
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const composer = useComposer(() => {
    setNotice(null)
  })
  const now = useNow()
  const { navigatorOnline } = useOnlineStatus()
  const town = MUNICIPALITY_LABELS[townId] ?? ''
  const place = town || t('town.province')
  const watch = useTownWatch(townId || homeTown)
  const isEmergency = watch.level === 'emergency'
  const { today, official, visible, elsewhere, isLoading, hasFailed, retry } = useTodaysPosts(
    town,
    now,
  )
  const state = feedStateFor(visible, isLoading, hasFailed)
  const isEmpty = visible.length === 0
  const isQuietAndEmpty = state === 'quiet' && isEmpty
  const hasOfficial = official.length > 0
  const isWatchCalm = watch.level === 'calm'
  const { incidents, active, isClear } = useTownReports(town, isQuietAndEmpty ? 7 : 1)
  const { uid: myUid, needsAccount } = useMe()
  const { agreementWith, agree, undo } = useAgree(today, myUid)
  const { reportingId, asking, ask, flag } = useFlag(setNotice)

  const postProps = {
    isEmergency,
    myUid,
    incidents,
    reportingId,
    agreementWith,
    onReport: (update: SituationUpdate) => {
      if (needsAccount) setNotice('feed.account.flag')
      else ask(update)
    },
    // One tap only speaks for the town this phone lives in.
    onAgree: (update: SituationUpdate) => {
      const canSend = navigatorOnline && hasFirebaseConfig()
      if (needsAccount) setAgreeing(update)
      else if (canSend && update.municipalityId === homeTown) agree(update)
      else composer.open(update.condition)
    },
    onUndo: undo,
    homeTown,
    isWatchCalm,
  }

  return (
    <div lang={language} className="h-full overflow-y-auto bg-white">
      <div className="mx-auto w-full max-w-lg pb-6">
        <SceneHeader
          title={t('feed.title')}
          sky={isEmergency ? 'emergency' : skyFor(state, now)}
          mood={isEmergency ? 'alarm' : MOODS[state]}
          isSlim
        />
        <TownTabs townId={townId} homeTown={homeTown} onChange={setTownId} />

        <div className="grid grid-cols-1 gap-2 bg-[#DDE4E3]">
          <OfficialRow watch={watch} town={town} isEmpty={isEmpty} />
          <FeedStatus
            isEmpty={isEmpty && !hasOfficial}
            place={place}
            isLoading={isLoading}
            hasFailed={hasFailed}
            isOnline={navigatorOnline}
            onRetry={retry}
          />
          {/* Stays in sight: the flagged post can be far below. */}
          <div className="sticky top-0 z-float empty:hidden">
            <FeedNotice notice={notice} />
          </div>
          <ComposerArea
            composer={composer}
            townId={townId}
            isOnline={navigatorOnline}
            isEmergency={isEmergency}
            canSaySafe={isWatchCalm}
            needsAccount={needsAccount}
            onPosted={() => {
              composer.close()
              setNotice('feed.notice.posted')
            }}
          />
          <Stories incidents={active} isOneTown={town !== ''} now={now} />
          <OfficePosts posts={official} />
          {/* Nothing playful beside trouble, here or next door. The picture is the home town's. */}
          {isQuietAndEmpty &&
          !hasOfficial &&
          isWatchCalm &&
          isClear &&
          townId &&
          townId === homeTown ? (
            <TownToday townId={townId} now={now} />
          ) : null}
          {isEmpty ? (
            <QuietDay elsewhere={elsewhere} place={place} now={now} {...postProps} />
          ) : (
            <Posts updates={visible} isOneTown={town !== ''} {...postProps} />
          )}
        </div>
      </div>
      {asking ? (
        <FlagSheet
          post={asking}
          onFlag={(why) => void flag(asking, why)}
          onClose={() => {
            ask(null)
          }}
        />
      ) : null}
      {agreeing ? (
        <AccountSheet
          post={agreeing}
          onClose={() => {
            setAgreeing(null)
          }}
        />
      ) : null}
    </div>
  )
}
