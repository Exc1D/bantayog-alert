import { AlertTriangle, MapPinOff, UsersRound } from 'lucide-react'
import { kmBetween } from '@bantayog/shared-validators'
import { useCaller } from '../hooks/useCaller'
import { t } from '../lib/language'
import { useMyPlace } from '../hooks/useMyPlace'
import { Notice } from '../components/ui'
import type { Job } from '../data/job'
import {
  dangerText,
  distance,
  peopleText,
  PIN_DOUBT,
  PIN_WARNING,
  placeName,
  typeName,
} from '../lib/words'
import styles from './Job.module.css'

/** What it is and where. The first thing anyone needs, the same on every screen. */
export function JobFacts({ job }: { job: Job }) {
  const here = useMyPlace()
  const { words } = useCaller(job.id)
  // The middle of the town says nothing about how far it is.
  const km = here && job.location && job.pin !== 'town' ? kmBetween(here, job.location) : null
  // The office calls it high danger as soon as people are trapped or hurt.
  const { trapped = false, injured = false } = job.people ?? {}
  const isBad = job.severity === 'high' || trapped || injured
  return (
    <>
      <div className={styles.title}>
        <h1 className={styles.what}>{typeName(job.type)}</h1>
        {isBad && <p className={styles.bad}>{t('Very serious')}</p>}
      </div>
      <PeopleAtRisk job={job} />
      <div className={styles.place}>
        <p className={styles.where}>{placeName(job)}</p>
        {job.pin !== 'exact' && (
          <p className={styles.doubt}>
            <MapPinOff size={22} strokeWidth={2.4} aria-hidden="true" />
            <span>{t(PIN_WARNING)}</span>
          </p>
        )}
        {job.landmark && (
          <p className={styles.near}>{t('Near: {place}', { place: job.landmark })}</p>
        )}
        {km !== null && (
          <p className={`${styles.soft ?? ''} ${styles.far ?? ''}`}>
            {t('{distance} from you in a straight line', { distance: distance(km) })}
          </p>
        )}
      </div>
      {job.pin !== 'exact' && (
        <Notice tone="warn" icon={MapPinOff}>
          {t(PIN_DOUBT[job.pin])}
        </Notice>
      )}
      {words && <p className={styles.near}>{t('Caller: “{words}”', { words })}</p>}
    </>
  )
}

function PeopleAtRisk({ job: { people } }: { job: Job }) {
  if (!people) return null
  const isDanger = people.trapped || people.injured
  const details = peopleText(people)
  return (
    <Notice
      className={styles.people}
      tone={isDanger ? 'risk' : 'warn'}
      icon={isDanger ? AlertTriangle : UsersRound}
    >
      <span className={styles.strong}>{dangerText(people)}</span>
      {details && <p className={styles.near}>{details}</p>}
      {people.urgencyReason && (
        <p className={styles.near}>{t('Caller: “{words}”', { words: people.urgencyReason })}</p>
      )}
    </Notice>
  )
}
