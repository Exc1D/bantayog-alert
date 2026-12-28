import { Undo2 } from 'lucide-react'
import { Button } from '../components/ui'
import { useJobs } from '../data/Jobs'
import type { Saved } from '../data/outbox'
import { updateText } from '../lib/words'
import styles from './Job.module.css'

/** What was tapped a moment ago and can still be taken back. */
export const held = (saved: Saved[], now: number) =>
  saved.filter(({ heldUntil, isRefused }) => !isRefused && heldUntil > now)

/**
 * It takes the place of the button that was tapped, so a second tap by a shaking
 * hand can never answer the next question by mistake.
 */
export function Held({ saved }: { saved: Saved[] }) {
  const { undo } = useJobs()
  const last = saved.at(-1)
  if (!last) return null
  return (
    <div className={styles.step} role="status">
      <span>{updateText(last.update)}</span>
      <Button
        icon={Undo2}
        onClick={() => {
          undo(saved.map(({ id }) => id))
        }}
      >
        Undo
      </Button>
    </div>
  )
}
