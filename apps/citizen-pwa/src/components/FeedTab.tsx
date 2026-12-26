import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronDown, ChevronRight, Siren } from 'lucide-react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useNow } from '../hooks/useNow.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { useOfficialEmergency } from '../hooks/useOfficialEmergency.js'
import { useOnlineStatus } from '../hooks/useOnlineStatus.js'
import { useSituationUpdates } from '../hooks/useSituationUpdates.js'
import { hasFirebaseConfig } from '../services/firebase.js'
import { reportSituationUpdate, type SituationUpdate } from '../services/situation-updates.js'
import type { MessageKey } from '../utils/translations.js'
import { Composer } from './FeedTab/Composer.js'
import { CONDITIONS, isTrouble } from './FeedTab/conditions.js'
import { ComposerBar } from './FeedTab/ComposerBar.js'
import { Stories } from './FeedTab/Stories.js'
import { FeedCard } from './FeedTab/FeedCard.js'
import { countPeople, groupPosts } from './FeedTab/group-posts.js'
import { ErrorNote } from './ErrorNote.js'
import type { BantayMood } from './HomeTab/Bantay.js'
import { skyForHour, type Sky } from './HomeTab/TownScene.js'
import { SceneHeader } from './SceneHeader.js'
import { MUNICIPALITY_LABELS } from './SubmitReportForm/location-constants.js'
import { TownSelect } from './TownSelect.js'

const FEED_WINDOW_MS = 24 * 60 * 60 * 1000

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

const SUMMARY_KEYS: readonly MessageKey[] = ['feed.summaryNone', 'feed.summaryOne']

/** The trouble most neighbors mention, so the page answers before anyone scrolls. */
function mainTrouble(
  updates: SituationUpdate[],
): { condition: SituationUpdate['condition']; count: number } | null {
  const conditions = new Set(updates.map(({ condition }) => condition).filter(isTrouble))
  const counts = [...conditions].map((condition): [SituationUpdate['condition'], number] => [
    condition,
    countPeople(updates.filter((update) => update.condition === condition)),
  ])
  const [first] = counts.sort((a, b) => b[1] - a[1])
  return first ? { condition: first[0], count: first[1] } : null
}

function FeedNews({ updates, place }: { updates: SituationUpdate[]; place: string }) {
  const { t } = useLanguage()
  const count = updates.length
  const trouble = mainTrouble(updates)
  if (!trouble) return <p>{t(SUMMARY_KEYS[count] ?? 'feed.summaryMany', { count, place })}</p>
  return (
    <p className="font-display text-lg font-extrabold leading-tight">
      {t(trouble.count === 1 ? 'feed.summaryTroubleOne' : 'feed.summaryTroubleMany', {
        count: trouble.count,
        condition: t(CONDITIONS[trouble.condition].labelKey),
      })}
    </p>
  )
}

/** How many neighbors have posted, and whether that may be old. */
function FeedSummary({
  updates,
  place,
  isLoading,
  hasFailed,
  isOnline,
  onRetry,
}: {
  updates: SituationUpdate[]
  place: string
  isLoading: boolean
  hasFailed: boolean
  isOnline: boolean
  onRetry: () => void
}) {
  const { t } = useLanguage()
  const count = updates.length
  if (isLoading && count === 0) return <p role="status">{t('feed.loading')}…</p>
  if (hasFailed && count === 0) {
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
      <FeedNews updates={updates} place={place} />
      {hasFailed || !isOnline ? <p>{t('home.now.stale')}</p> : null}
    </div>
  )
}

/**
 * In an official emergency, trouble comes first and posts that see none are
 * folded away: one person's dry street must not look like an all-clear.
 */
function Posts({
  updates,
  isOneTown,
  isEmergency,
  reportingId,
  onReport,
  onAgree,
}: {
  updates: SituationUpdate[]
  isOneTown: boolean
  isEmergency: boolean
  reportingId: string | null
  onReport: (updateIds: string[]) => void
  onAgree: (update: SituationUpdate) => void
}) {
  const { t } = useLanguage()
  const folded = isEmergency ? updates.filter(({ condition }) => condition === 'safe') : []
  const shown = updates.filter((update) => !folded.includes(update))
  const cards = (list: SituationUpdate[]) =>
    groupPosts(list).map((group, index, groups) => (
      <FeedCard
        key={group.lead.id}
        group={group}
        isOneTown={isOneTown}
        isEmergency={isEmergency}
        position={index + 1}
        setSize={groups.length}
        isReporting={reportingId === group.lead.id}
        onAgree={() => {
          onAgree(group.lead)
        }}
        onReport={() => {
          onReport(group.ids)
        }}
      />
    ))
  return (
    <>
      <div role="feed" aria-label={t('feed.feedAria')} className="grid grid-cols-1 gap-2">
        {cards(shown)}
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
          <div className="mt-2 grid grid-cols-1 gap-2">{cards(folded)}</div>
        </details>
      ) : null}
      {/* A feed with an end: people come to know, not to scroll. */}
      <p className="m-0 flex items-center justify-center gap-2 px-4 py-5 text-center text-[0.9375rem] font-semibold text-surface-900">
        <CheckCircle2 size={20} aria-hidden="true" className="shrink-0 text-brand-600" />
        {t('feed.end')}
      </p>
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
      {t(notice)}
    </p>
  )
}

export function FeedTab() {
  const { language, t } = useLanguage()
  const homeTown = useHomeTown()
  const [townId, setTownId] = useState(homeTown ?? '')
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const [reportingId, setReportingId] = useState<string | null>(null)
  const [isComposerOpen, setIsComposerOpen] = useState(false)
  const [startWith, setStartWith] = useState<SituationUpdate['condition'] | ''>('')
  const composerRef = useRef<HTMLDivElement>(null)
  const now = useNow()
  const { navigatorOnline } = useOnlineStatus()
  const town = MUNICIPALITY_LABELS[townId] ?? ''
  const isEmergency = useOfficialEmergency(townId || homeTown)
  const { updates, loading, error, retry } = useSituationUpdates({
    municipality: town,
  })
  const visible = updates.filter(({ createdAt }) => {
    const age = now - createdAt
    return age >= 0 && age <= FEED_WINDOW_MS
  })
  const state = feedStateFor(visible, loading, Boolean(error))
  // An empty page is an invitation: the first question is already on it.
  const isQuietAndEmpty = state === 'quiet' && visible.length === 0

  function openComposer(condition: SituationUpdate['condition'] | ''): void {
    setNotice(null)
    setStartWith(condition)
    setIsComposerOpen(true)
    composerRef.current?.scrollIntoView({ block: 'start' })
  }

  async function handleReport(updateIds: string[]): Promise<void> {
    if (reportingId) return
    setReportingId(updateIds[0] ?? null)
    try {
      // The reason is read by moderators, not the citizen: keep it in English.
      await Promise.all(updateIds.map((id) => reportSituationUpdate(id, 'Needs review')))
      setNotice('feed.notice.reported')
    } catch (err: unknown) {
      console.error('Failed to report situation update', err)
      setNotice('feed.notice.reportFailed')
    } finally {
      setReportingId(null)
    }
  }

  // Above the posts it is about, or on top when there are none.
  const summary = (
    <div className="bg-white px-4 py-2.5 text-base leading-snug text-surface-900 [&_p]:m-0">
      <FeedSummary
        updates={visible}
        place={town || t('town.province')}
        isLoading={loading}
        hasFailed={Boolean(error)}
        isOnline={navigatorOnline}
        onRetry={retry}
      />
    </div>
  )

  return (
    <div lang={language} className="h-full overflow-y-auto bg-[#DDE4E3]">
      <div className="mx-auto w-full max-w-lg pb-6">
        <SceneHeader
          title={t('feed.title')}
          sky={isEmergency ? 'emergency' : skyFor(state, now)}
          mood={isEmergency ? 'alarm' : MOODS[state]}
          isSlim
        />
        <TownTabs townId={townId} homeTown={homeTown} onChange={setTownId} />

        <div className="grid grid-cols-1 gap-2">
          {isEmergency ? <FollowOfficial /> : null}
          {visible.length === 0 ? summary : null}
          <FeedNotice notice={notice} />
          <div ref={composerRef} className="scroll-mt-2">
            {isComposerOpen || isQuietAndEmpty ? (
              <Composer
                key={startWith}
                isAvailable={hasFirebaseConfig()}
                isOnline={navigatorOnline}
                townId={townId}
                startWith={startWith}
                isEmergency={isEmergency}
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
              <ComposerBar onOpen={openComposer} />
            )}
          </div>
          <Stories key={town} town={town} now={now} />
          {visible.length > 0 ? summary : null}
          {visible.length > 0 ? (
            <Posts
              updates={visible}
              isOneTown={town !== ''}
              isEmergency={isEmergency}
              reportingId={reportingId}
              onReport={(updateIds) => {
                void handleReport(updateIds)
              }}
              onAgree={({ condition }) => {
                openComposer(condition)
              }}
            />
          ) : null}
        </div>
      </div>
    </div>
  )
}
