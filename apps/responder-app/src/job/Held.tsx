import { Undo2 } from 'lucide-react'
import { Button } from '../components/ui'
import { useJobs } from '../data/Jobs'
import type { Saved } from '../data/outbox'
import { useNow } from '../hooks/useNow'
import { t } from '../lib/language'
import { typeName, updateText } from '../lib/words'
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
      <Button
        icon={Undo2}
        onClick={() => {
          undo(saved.map(({ id }) => id))
        }}
      >
        {t('Undo')}
      </Button>
    </div>
  )
}
