import { Check, CloudOff, X } from 'lucide-react'
import { Button, Notice } from '../components/ui'
import { useJobs } from '../data/Jobs'
import type { Saved } from '../data/outbox'
import type { Line } from '../data/useOpenJobs'
import { t } from '../lib/language'
import { updateText } from '../lib/words'
import styles from './Job.module.css'

/** What the responder said. One tap can be two steps, and that they saw the news goes by itself. */
const isSaid = ({ update }: Saved) =>
  !(update.kind === 'step' && update.to === 'acknowledged') && update.kind !== 'seen'

const words = (saved: Saved[]) => saved.map(({ update }) => updateText(update))

// A second or two is normal. Saying so every time would only alarm people. Without
// a line there is nothing to wait for.
export const slow = (saved: Saved[], now: number, line: Line) =>
  saved.filter(({ at, heldUntil }) => now - Math.max(at, heldUntil) > (line === 'lost' ? 0 : 4_000))

// An SOS has its own bar and screen, on every page.
const withoutSos = (saved: Saved[]) =>
  saved.filter((one) => one.update.kind !== 'sos' && isSaid(one))

/** What the office does not have yet. Quiet when there is nothing to worry about. */
export function Waiting({ saved, now }: { saved: Saved[]; now: number }) {
  const { line } = useJobs()
  const said = words(withoutSos(slow(saved, now, line)))
  if (said.length === 0) return null
  return (
    <Notice tone="warn" icon={CloudOff} role="status">
      {t('Saved on this phone. The office does not have it yet:')}
      <ul className={styles.said}>
        {said.map((word, i) => (
          <li key={i}>{word}</li>
        ))}
      </ul>
      <p className={styles.soft}>{t('It sends by itself when the signal is back.')}</p>
    </Notice>
  )
}

/** Without `onKnow` something else on the screen says that they have read it. */
export function Refused({ saved: all, onKnow }: { saved: Saved[]; onKnow?: () => void }) {
  const saved = withoutSos(all)
  if (saved.length === 0) return null
  return (
    <Notice tone="risk" icon={X} role="alert">
      {t('The office did not get this:')}
      <ul className={styles.said}>
        {saved.map(({ id, update }) => (
          <li key={id}>{updateText(update)}</li>
        ))}
      </ul>
      <p className={styles.soft}>{t('Tell them by phone if it matters.')}</p>
      {onKnow && (
        <Button icon={Check} onClick={onKnow}>
          {t('OK')}
        </Button>
      )}
    </Notice>
  )
}
