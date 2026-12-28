import { Fragment, useEffect } from 'react'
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

/** The same words once, under all the places that they are about. */
function byWords(jobs: Job[]): [words: string, about: Job[]][] {
  const groups = new Map<string, Job[]>()
  for (const job of jobs) {
    const words = whatNow(job) ?? ''
    groups.set(words, [...(groups.get(words) ?? []), job])
  }
  return [...groups]
}

/**
 * It stays until they say they know: nobody should drive on into a storm for nothing.
 * Each one is named. Which of them they are driving to, the phone can only guess.
 */
export function EndedScreen({ jobs }: { jobs: [Job, ...Job[]] }) {
  const [first] = jobs
  const ids = jobs.map(({ id }) => id)
  const { uid, know, loose } = useJobs()
  // Tapped without signal, and the job was over before it got there.
  const refused = loose.filter(({ dispatchId, isRefused }) => isRefused && ids.includes(dispatchId))
  const office = useOffice(first.townId)
  useEffect(keepBeeping, [])
  return (
    <div className={styles.screen}>
      <StatusBar />
      <main className={styles.body}>
        <CircleSlash2 size={64} className={styles.endedIcon} aria-hidden="true" />
        <h1 className={styles.what} role="alert">
          {jobs.length > 1 ? t('{n} jobs are off', { n: jobs.length }) : stageName(first.stage)}
        </h1>
        {byWords(jobs).map(([words, about]) => (
          <Fragment key={words}>
            {about.map((job) => (
              <p key={job.id} className={styles.where}>
                {typeName(job.type)}, {placeName(job)}
              </p>
            ))}
            {words && <p className={styles.near}>{words}</p>}
          </Fragment>
        ))}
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
            if (ids.includes(lastJob(uid)?.id ?? '')) remember(backAt(uid), Date.now())
            ids.forEach((id) => {
              know(id)
            })
          }}
        >
          {t('OK, I know')}
        </SteadyButton>
        <SosButton job={first} />
      </div>
    </div>
  )
}
