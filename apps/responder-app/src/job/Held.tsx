import { useLocation } from 'react-router-dom'
import { CheckCheck, Undo2 } from 'lucide-react'
import { Notice, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import type { Saved, Update } from '../data/outbox'
import { usePhotos } from '../data/photos'
import { lastTold } from '../data/seen-jobs'
import { useNow } from '../hooks/useNow'
import { t } from '../lib/language'
import { recall } from '../lib/remember'
import { clock, typeName, updateText } from '../lib/words'
import { PhotosLeft } from './PhotosLeft'
import { askAgain } from './seen-news'
import styles from './Job.module.css'

/** What was tapped a moment ago and can still be taken back, on whatever job. */
export function useHeld(): Saved[] {
  const { open, loose } = useJobs()
  const now = useNow(1_000)
  return [...open.flatMap(({ waiting }) => waiting), ...loose].filter(
    ({ heldUntil, isRefused }) => !isRefused && heldUntil > now,
  )
}

/**
 * It takes the place of the button that was tapped, so a second tap by a shaking
 * hand can never answer the next question by mistake.
 */
export function Held({ saved, jobId }: { saved: Saved[]; jobId?: string }) {
  const { open, undo } = useJobs()
  const last = saved.at(-1)
  if (!last) return null
  // After "done" the next job is on the screen, and this is still about the last one.
  const other =
    last.dispatchId === jobId ? undefined : open.find(({ id }) => id === last.dispatchId)
  return (
    <div className={styles.step} role="status">
      <span>
        {other && `${typeName(other.type)}: `}
        {updateText(last.update)}
      </span>
      <SteadyButton
        icon={Undo2}
        onClick={() => {
          // One tap can be two updates. What was tapped before that stays.
          const tapped = saved.filter(({ at }) => at === last.at)
          undo(tapped.map(({ id }) => id))
          if (tapped.some(({ update }) => update.kind === 'seen')) askAgain(last.dispatchId)
        }}
      >
        {t('Undo')}
      </SteadyButton>
    </div>
  )
}

/** It is hard to say no. Nobody should drive home wondering if it was wrong. */
const COULD_NOT: Update['kind'][] = ['decline', 'stop']

/** The job is gone from the screen. This says that the office got the end of it. */
export function LastTold({ uid, now, forMs }: { uid: string; now: number; forMs: number }) {
  const told = recall(lastTold(uid)) as { update: Update; at: number } | null
  const left = usePhotos()
  if (!told || now - told.at > forMs) return null
  const { photoUploadId } = told.update as { photoUploadId?: string }
  // Without the photo they have only half of it. PhotosLeft says how that goes.
  if (left.some(({ id }) => id === photoUploadId)) return null
  return (
    <Notice tone="good" icon={CheckCheck} role="status">
      {t('The office has this:')} {updateText(told.update)} ({clock(told.at)})
      {COULD_NOT.includes(told.update.kind) && (
        <p>{t('Good that you said so. They can ask someone else now.')}</p>
      )}
    </Notice>
  )
}

/** The job and the start page show it themselves. Every other page shows it on top. */
export function JustTold() {
  const { pathname } = useLocation()
  const { uid } = useJobs()
  const now = useNow(1_000)
  const recent = useHeld()
  if (pathname === '/' || pathname === '/after' || pathname.startsWith('/dispatches/')) return null
  return (
    <div className={styles.justTold}>
      {recent.length > 0 ? (
        <Held saved={recent} />
      ) : (
        <>
          <LastTold uid={uid} now={now} forMs={15_000} />
          {/* The page about an emergency says it itself. */}
          {pathname !== '/report' && <PhotosLeft now={now} />}
        </>
      )}
    </div>
  )
}
