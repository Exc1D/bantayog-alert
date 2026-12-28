import { useEffect } from 'react'
import { Check, CircleSlash2, Phone } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { ButtonLink, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import type { Job, Stage } from '../data/job'
import { backAt, lastJob } from '../data/seen-jobs'
import { useOffice } from '../hooks/useOffice'
import { keepBeeping } from '../lib/alarm'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { remember } from '../lib/remember'
import { placeName, stageName, typeName } from '../lib/words'
import { SAFE } from './sos'
import { SosButton } from './SosButton'
import { Refused } from './Updates'
import styles from './Job.module.css'

const WHAT_NOW: Partial<Record<Stage, Words>> = {
  called_off: 'You are not needed there any more. Stop if you are on the way.',
  someone_else:
    'The office sent another team. You are not needed there. Stop if you are on the way.',
  too_late: 'The office did not get an answer in time. You are not on this job.',
}

/** What they told got there after the end: "you are not needed" would be a wrong answer to it. */
function whatNow({ stage, changedAt, backupAt = 0, backupWhat = 'more help', says }: Job) {
  if (backupAt > changedAt) {
    return t('The office has your call for help: {what}. Call them to hear who is coming.', {
      what: translated(backupWhat),
    })
  }
  if (says?.gotAt !== undefined && says.gotAt > changedAt && says.text !== SAFE) {
    return t('The office has this from you: “{what}”. Call them to hear what to do.', {
      what: translated(says.text),
    })
  }
  const words = WHAT_NOW[stage]
  return words && t(words)
}

/** It stays until they say they know: nobody should drive on into a storm for nothing. */
export function EndedScreen({ job }: { job: Job }) {
  const next = whatNow(job)
  const { uid, know, loose } = useJobs()
  // Tapped without signal, and the job was over before it got there.
  const refused = loose.filter(({ dispatchId, isRefused }) => isRefused && dispatchId === job.id)
  const office = useOffice(job.townId)
  useEffect(keepBeeping, [job.id])
  return (
    <div className={styles.screen}>
      <StatusBar />
      <main className={styles.body}>
        <CircleSlash2 size={64} className={styles.endedIcon} aria-hidden="true" />
        <h1 className={styles.what} role="alert">
          {stageName(job.stage)}
        </h1>
        <p className={styles.where}>
          {typeName(job.type)}, {placeName(job)}
        </p>
        {next && <p className={styles.near}>{next}</p>}
        <Refused saved={refused} />
        <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
          {t('Call {office}', { office: translated(office.name) })}
        </ButtonLink>
      </main>
      <div className={styles.dock}>
        <SteadyButton
          look="go"
          icon={Check}
          onClick={() => {
            // They were on it, so they come back from it.
            if (lastJob(uid)?.id === job.id) remember(backAt(uid), Date.now())
            know(job.id)
          }}
        >
          {t('OK, I know')}
        </SteadyButton>
        <SosButton job={job} />
      </div>
    </div>
  )
}
