import { Siren } from 'lucide-react'
import { Button } from '../components/ui'
import type { Job } from '../data/job'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { ANSWERS_BODY } from '../lib/touch'
import { useSosHold } from './SosHold'
import styles from './Job.module.css'

function wordsFor(isHeld: boolean, isOnChest: boolean): Words {
  if (isHeld) return 'Keep holding'
  return isOnChest ? 'Hold with one finger' : 'Hold'
}

/**
 * The same button wherever a team can be in danger, also after its job is over.
 * Held, so that a pocket cannot call for help. A wet finger slides: that does not stop it.
 * `isOnChest`: the screen lies against their body, and only a whole hold of one finger counts.
 */
export function SosButton({ job, isOnChest = false }: { job: Job; isOnChest?: boolean }) {
  const { isHeld, isMissed, hold, ask } = useSosHold()
  return (
    <Button
      look={isHeld ? 'danger' : 'sos'}
      icon={Siren}
      className={styles.hold}
      // A flat thumb in a glove is wide too. The hold is what keeps a body out here.
      {...{ [ANSWERS_BODY]: '' }}
      aria-label={t('SOS: I am in danger. Hold to send')}
      onContextMenu={(event) => {
        event.preventDefault()
      }}
      onPointerDown={(touch) => {
        hold(job, touch, isOnChest)
      }}
      onClick={({ detail }) => {
        if (detail === 0) ask(job)
      }}
    >
      <strong>{isOnChest && isMissed ? t('SOS NOT SENT') : 'SOS'}</strong>
      {t(wordsFor(isHeld, isOnChest))}
    </Button>
  )
}
