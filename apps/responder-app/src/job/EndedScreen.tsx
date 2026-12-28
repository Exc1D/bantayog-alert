import { useEffect } from 'react'
import { Check, CircleSlash2, Phone } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink } from '../components/ui'
import { useJobs } from '../data/Jobs'
import type { Job, Stage } from '../data/job'
import { useOffice } from '../hooks/useOffice'
import { beep } from '../lib/alarm'
import { placeName, STAGE_NAME, typeName } from '../lib/words'
import styles from './Job.module.css'

const WHAT_NOW: Partial<Record<Stage, string>> = {
  called_off: 'You are not needed there any more. Stop if you are on the way.',
  someone_else:
    'The office sent another team. You are not needed there. Stop if you are on the way.',
  too_late: 'The office did not get an answer in time. You are not on this job.',
}

/** It stays until they say they know: nobody should drive on into a storm for nothing. */
export function EndedScreen({ job }: { job: Job }) {
  const { know } = useJobs()
  const office = useOffice(job.townId)
  useEffect(beep, [job.id])
  return (
    <div className={styles.screen}>
      <StatusBar />
      <main className={styles.body}>
        <CircleSlash2 size={64} className={styles.endedIcon} aria-hidden="true" />
        <h1 className={styles.what} role="alert">
          {STAGE_NAME[job.stage]}
        </h1>
        <p className={styles.where}>
          {typeName(job.type)}, {placeName(job)}
        </p>
        <p className={styles.near}>{WHAT_NOW[job.stage]}</p>
        <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
          Call {office.name}
        </ButtonLink>
      </main>
      <div className={styles.dock}>
        <Button
          look="go"
          icon={Check}
          onClick={() => {
            know(job.id)
          }}
        >
          OK, I know
        </Button>
      </div>
    </div>
  )
}
