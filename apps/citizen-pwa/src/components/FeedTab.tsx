import { useState } from 'react'
import { PenLine } from 'lucide-react'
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
import { isTrouble } from './FeedTab/conditions.js'
import { FeedCard } from './FeedTab/FeedCard.js'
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

/** How many neighbors have posted, and whether that may be old. */
function FeedSummary({
  count,
  place,
  isLoading,
  hasFailed,
  isOnline,
  onRetry,
}: {
  count: number
  place: string
  isLoading: boolean
  hasFailed: boolean
  isOnline: boolean
  onRetry: () => void
}) {
  const { t } = useLanguage()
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
      <p className="font-bold">{t(SUMMARY_KEYS[count] ?? 'feed.summaryMany', { count, place })}</p>
      {hasFailed || !isOnline ? <p>{t('home.now.stale')}</p> : null}
    </div>
  )
}

export function FeedTab() {
  const { language, t } = useLanguage()
  const homeTown = useHomeTown()
  const [townId, setTownId] = useState(homeTown ?? '')
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const [reportingId, setReportingId] = useState<string | null>(null)
  const [isComposerOpen, setIsComposerOpen] = useState(false)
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

  async function handleReport(updateId: string): Promise<void> {
    if (reportingId) return
    setReportingId(updateId)
    try {
      // The reason is read by moderators, not the citizen: keep it in English.
      await reportSituationUpdate(updateId, 'Needs review')
      setNotice('feed.notice.reported')
    } catch (err: unknown) {
      console.error('Failed to report situation update', err)
      setNotice('feed.notice.reportFailed')
    } finally {
      setReportingId(null)
    }
  }

  return (
    <div lang={language} className="h-full overflow-y-auto bg-white">
      <div className="mx-auto w-full max-w-lg pb-10">
        <SceneHeader
          title={t('feed.title')}
          sky={isEmergency ? 'emergency' : skyFor(state, now)}
          mood={isEmergency ? 'alarm' : MOODS[state]}
          isCompact
          controls={
            <TownSelect
              townId={townId}
              onChange={setTownId}
              label={t('feed.filterAria')}
              allLabel={t('town.all')}
            />
          }
        >
          <FeedSummary
            count={visible.length}
            place={town || t('town.province')}
            isLoading={loading}
            hasFailed={Boolean(error)}
            isOnline={navigatorOnline}
            onRetry={retry}
          />
        </SceneHeader>

        <div className="grid grid-cols-1 gap-3 px-4 pt-4">
          {notice === 'feed.notice.reportFailed' ? <ErrorNote message={notice} /> : null}
          {notice && notice !== 'feed.notice.reportFailed' ? (
            <p
              role="status"
              className="m-0 rounded-2xl bg-brand-100 px-4 py-3 text-base font-bold text-surface-900"
            >
              {t(notice)}
            </p>
          ) : null}
          {isComposerOpen || isQuietAndEmpty ? (
            <Composer
              isAvailable={hasFirebaseConfig()}
              isOnline={navigatorOnline}
              townId={townId}
              isEmergency={isEmergency}
              onStart={() => {
                setIsComposerOpen(true)
              }}
              onPosted={() => {
                setNotice('feed.notice.posted')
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
            <button
              type="button"
              onClick={() => {
                setNotice(null)
                setIsComposerOpen(true)
              }}
              className="btn btn--primary btn--full"
            >
              <PenLine size={20} aria-hidden="true" />
              {t('feed.compose')}
            </button>
          )}
          {visible.length > 0 ? (
            <div
              role="feed"
              aria-label={t('feed.feedAria')}
              className="mt-1 grid grid-cols-1 gap-3"
            >
              {visible.map((update, index) => (
                <FeedCard
                  key={update.id}
                  update={update}
                  isEmergency={isEmergency}
                  position={index + 1}
                  setSize={visible.length}
                  isReporting={reportingId === update.id}
                  onReport={() => {
                    void handleReport(update.id)
                  }}
                />
              ))}
            </div>
          ) : null}
          {visible.length === 0 && town && !loading ? (
            <button
              type="button"
              onClick={() => {
                setTownId('')
              }}
              className="btn btn--secondary btn--full"
            >
              {t('feed.seeAllTowns')}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
