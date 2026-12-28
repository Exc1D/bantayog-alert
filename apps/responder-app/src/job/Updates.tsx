import { Check, CloudOff, X } from 'lucide-react'
import { Button, Notice } from '../components/ui'
import type { Saved } from '../data/outbox'
import { t } from '../lib/language'
import { updateText } from '../lib/words'
import styles from './Job.module.css'

/** One tap can be two steps for the server. The responder said one thing. */
const isSaid = ({ update }: Saved) => !(update.kind === 'step' && update.to === 'acknowledged')

const words = (saved: Saved[]) => saved.filter(isSaid).map(({ update }) => updateText(update))

// A second or two is normal. Saying so every time would only alarm people.
export const slow = (saved: Saved[], now: number) =>
  saved.filter(({ at, heldUntil }) => now - Math.max(at, heldUntil) > 4_000)

// An SOS has its own bar and screen, on every page.
const withoutSos = (saved: Saved[]) => saved.filter(({ update }) => update.kind !== 'sos')

/** What the office does not have yet. Quiet when there is nothing to worry about. */
export function Waiting({ saved, now }: { saved: Saved[]; now: number }) {
  const said = words(withoutSos(slow(saved, now)))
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

export function Refused({ saved: all, onKnow }: { saved: Saved[]; onKnow: () => void }) {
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
      <Button icon={Check} onClick={onKnow}>
        {t('OK')}
      </Button>
    </Notice>
  )
}
