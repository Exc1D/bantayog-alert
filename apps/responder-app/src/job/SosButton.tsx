import { Siren } from 'lucide-react'
import { Button } from '../components/ui'
import type { Job } from '../data/job'
import { t } from '../lib/language'
import { useSosHold } from './SosHold'
import styles from './Job.module.css'

/** Two centimetres. A thumb in a glove is less, and a body against the screen is more. */
const FINGER_PX = 130
export const isFinger = (touch: { isPrimary: boolean; width: number; height: number }) =>
  touch.isPrimary && Math.max(touch.width, touch.height) <= FINGER_PX

/**
 * The same button wherever a team can be in danger, also after its job is over.
 * Held, so that a pocket cannot call for help. A wet finger slides: that does not stop it.
 * `isOnChest`: the screen lies against their body, and only a whole hold of one finger counts.
 */
export function SosButton({ job, isOnChest = false }: { job: Job; isOnChest?: boolean }) {
  const { isHeld, hold, ask } = useSosHold()
  return (
    <Button
      look={isHeld ? 'danger' : 'sos'}
      icon={Siren}
      className={styles.hold}
      aria-label={t('SOS: I am in danger. Hold to send')}
      onContextMenu={(event) => {
        event.preventDefault()
      }}
      onPointerDown={(touch) => {
        if (!isOnChest || isFinger(touch)) hold(job, touch.pointerId, isOnChest)
      }}
      onClick={({ detail }) => {
        if (detail === 0) ask(job)
      }}
    >
      <strong>SOS</strong>
      {isHeld ? t('Keep holding') : t(isOnChest ? 'Hold with one finger' : 'Hold')}
    </Button>
  )
}
