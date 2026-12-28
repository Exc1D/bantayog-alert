import { Siren } from 'lucide-react'
import { Button } from '../components/ui'
import type { Job } from '../data/job'
import { t } from '../lib/language'
import { useSosHold } from './SosHold'
import styles from './Job.module.css'

/**
 * The same button wherever a team can be in danger, also after its job is over.
 * Held, so that a pocket cannot call for help. A wet finger slides: that does not stop it.
 */
export function SosButton({ job }: { job: Job }) {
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
      onPointerDown={({ pointerId }) => {
        hold(job, pointerId)
      }}
      onClick={({ detail }) => {
        if (detail === 0) ask(job)
      }}
    >
      <strong>SOS</strong>
      {isHeld ? t('Keep holding') : t('Hold')}
    </Button>
  )
}
