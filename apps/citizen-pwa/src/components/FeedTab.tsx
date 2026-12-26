import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronDown, ChevronRight, Siren } from 'lucide-react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useNow } from '../hooks/useNow.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { useMe } from '../hooks/useMe.js'
import { useTownWatch } from '../hooks/useTownWatch.js'
import { useOnlineStatus } from '../hooks/useOnlineStatus.js'
import { usePublicIncidents } from '../hooks/usePublicIncidents.js'
import { useSituationUpdates } from '../hooks/useSituationUpdates.js'
import { hasFirebaseConfig } from '../services/firebase.js'
import { reportSituationUpdate, type SituationUpdate } from '../services/situation-updates.js'
import type { MessageKey } from '../utils/translations.js'
import { Composer } from './FeedTab/Composer.js'
import { CONDITIONS, isTrouble } from './FeedTab/conditions.js'
import { ComposerBar } from './FeedTab/ComposerBar.js'
import { Stories } from './FeedTab/Stories.js'
import { FeedCard } from './FeedTab/FeedCard.js'
import { canAgreeWith, groupPosts } from './FeedTab/group-posts.js'
import { useAgree, type Agreement } from './FeedTab/useAgree.js'
import { ErrorNote } from './ErrorNote.js'
import type { BantayMood } from './HomeTab/Bantay.js'
import { DoneThisWeek } from './HomeTab/HappeningList.js'
import { isActiveIncident } from './HomeTab/town-status.js'
import { skyForHour, type Sky } from './HomeTab/TownScene.js'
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
  if (updates.some(({ condition }) => isTrouble(condition))) return 'trouble'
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
  if (isLoading && isEmpty) return <p role="status">{t('feed.loading')}…</p>
  if (hasFailed && isEmpty) {
    return (
      <div role="alert">
        <p className="font-bold">{t('feed.error')}</p>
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
  return (
    <div role="status">
      {isEmpty ? <p>{t('feed.none', { place })}</p> : null}
      {hasFailed || !isOnline ? <p>{t('home.now.stale')}</p> : null}
    </div>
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

function PostCards({
  updates,
  isOneTown,
  isEmergency,
  myUid,
  incidents,
  reportingId,
  onReport,
  agreementWith,
  onAgree,
  onUndo,
}: PostProps & { isOneTown: boolean }) {
  return groupPosts(updates).map((group, index, groups) => {
    const { lead } = group
    const isMine = lead.authorUid === myUid
    return (
      <FeedCard
        key={lead.id}
        group={group}
        isOneTown={isOneTown}
        isEmergency={isEmergency}
        position={index + 1}
        setSize={groups.length}
        isReporting={reportingId === lead.id}
        pinId={pinFor(lead, incidents)}
        agreement={canAgreeWith(lead) && !isMine ? agreementWith(lead) : null}
        onAgree={() => {
          onAgree(lead)
        }}
        onUndo={onUndo}
        onReport={() => {
          onReport(lead)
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

/** Before any post: what staff say beats what a neighbor says. */
function FollowOfficial() {
  const { t } = useLanguage()
  return (
    <Link
      to="/alerts"
      className="flex min-h-12 items-center gap-2.5 bg-[#FFE9E3] px-4 py-2 text-base font-bold leading-snug text-surface-900 no-underline"
    >
      <Siren size={22} aria-hidden="true" className="shrink-0 text-danger-600" />
      <span className="min-w-0 flex-1">{t('feed.followOfficial')}</span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
    </Link>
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

/** Posts of the last day, split into the town on screen and everywhere else. */
function useTodaysPosts(town: string, now: number) {
  const { updates, loading, error, retry } = useSituationUpdates()
  const today = updates.filter(({ createdAt }) => {
    const age = now - createdAt
    return age >= 0 && age <= FEED_WINDOW_MS
  })
  const isHere = ({ municipalityLabel }: SituationUpdate) => !town || municipalityLabel === town
  return {
    today,
    visible: today.filter(isHere),
    elsewhere: today.filter((update) => !isHere(update)).slice(0, MAX_ELSEWHERE),
    isLoading: loading,
    hasFailed: Boolean(error),
    retry,
  }
}

/** Flagging one post for the moderators. */
function useFlag(onResult: (notice: MessageKey) => void) {
  const [reportingId, setReportingId] = useState<string | null>(null)
  async function flag({ id }: SituationUpdate): Promise<void> {
    if (reportingId) return
    setReportingId(id)
    try {
      // The reason is read by moderators, not the citizen: keep it in English.
      await reportSituationUpdate(id, 'Needs review')
      onResult('feed.notice.reported')
    } catch (err: unknown) {
      console.error('Failed to report situation update', err)
      onResult('feed.notice.reportFailed')
    } finally {
      setReportingId(null)
    }
  }
  return { reportingId, flag }
}

export function FeedTab() {
  const { language, t } = useLanguage()
  const homeTown = useHomeTown()
  const [townId, setTownId] = useState(homeTown ?? '')
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const [isComposerOpen, setIsComposerOpen] = useState(false)
  const [startWith, setStartWith] = useState<SituationUpdate['condition'] | ''>('')
  const composerRef = useRef<HTMLDivElement>(null)
  const now = useNow()
  const { navigatorOnline } = useOnlineStatus()
  const town = MUNICIPALITY_LABELS[townId] ?? ''
  const place = town || t('town.province')
  const watch = useTownWatch(townId || homeTown)
  const isEmergency = watch === 'emergency'
  const { today, visible, elsewhere, isLoading, hasFailed, retry } = useTodaysPosts(town, now)
  const state = feedStateFor(visible, isLoading, hasFailed)
  const isEmpty = visible.length === 0
  // An empty page is an invitation: the first question is already on it.
  const isQuietAndEmpty = state === 'quiet' && isEmpty
  const nearby = usePublicIncidents({ municipality: town }, isQuietAndEmpty ? 7 : 1)
  const incidents = nearby.incidents.filter(
    // The last town's reports stay for a moment after the town changes.
    ({ municipalityLabel }) => !town || municipalityLabel === town,
  )
  const { uid: myUid, needsAccount } = useMe()
  const { agreementWith, agree, undo } = useAgree(today, myUid)
  const { reportingId, flag } = useFlag(setNotice)

  function openComposer(condition: SituationUpdate['condition'] | ''): void {
    setNotice(null)
    setStartWith(condition)
    setIsComposerOpen(true)
    composerRef.current?.scrollIntoView({ block: 'start' })
  }

  const postProps = {
    isEmergency,
    myUid,
    incidents,
    reportingId,
    agreementWith,
    onReport: (update: SituationUpdate) => {
      if (needsAccount) setNotice('feed.account.flag')
      else void flag(update)
    },
    // One tap only speaks for the town this phone lives in.
    onAgree: (update: SituationUpdate) => {
      const canSend = navigatorOnline && hasFirebaseConfig() && !needsAccount
      if (canSend && update.municipalityId === homeTown) agree(update)
      else openComposer(update.condition)
    },
    onUndo: undo,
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
          {isEmergency ? <FollowOfficial /> : null}
          {isEmpty || hasFailed || !navigatorOnline ? (
            <div className="bg-white px-4 py-2.5 text-base leading-snug text-surface-900 [&_p]:m-0">
              <FeedStatus
                isEmpty={isEmpty}
                place={place}
                isLoading={isLoading}
                hasFailed={hasFailed}
                isOnline={navigatorOnline}
                onRetry={retry}
              />
            </div>
          ) : null}
          <FeedNotice notice={notice} />
          <div ref={composerRef} className="scroll-mt-2">
            {isComposerOpen || isQuietAndEmpty ? (
              <Composer
                key={startWith}
                isAvailable={hasFirebaseConfig()}
                isOnline={navigatorOnline}
                townId={townId}
                startWith={startWith}
                canSaySafe={watch === 'calm'}
                needsAccount={needsAccount}
                onStart={() => {
                  setIsComposerOpen(true)
                }}
                onPosted={() => {
                  setNotice('feed.notice.posted')
                  setStartWith('')
                  setIsComposerOpen(false)
                }}
                onClose={
                  isQuietAndEmpty
                    ? null
                    : () => {
                        setIsComposerOpen(false)
                      }
                }
              />
            ) : (
              <ComposerBar isEmergency={isEmergency} onOpen={openComposer} />
            )}
          </div>
          <Stories
            incidents={incidents.filter(({ submittedAt }) => now - submittedAt <= FEED_WINDOW_MS)}
            isOneTown={town !== ''}
            now={now}
          />
          {isEmpty ? (
            <QuietDay elsewhere={elsewhere} place={place} now={now} {...postProps} />
          ) : (
            <Posts updates={visible} isOneTown={town !== ''} {...postProps} />
          )}
        </div>
      </div>
    </div>
  )
}
