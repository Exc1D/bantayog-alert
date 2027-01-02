import { AlertTriangle, MapPinOff, UsersRound } from 'lucide-react'
import { kmBetween } from '@bantayog/shared-validators'
import { useCaller } from '../hooks/useCaller'
import { t } from '../lib/language'
import { useMyPlace } from '../hooks/useMyPlace'
import { Notice } from '../components/ui'
import type { Incident } from '../data/incident'
import type { Job } from '../data/job'
import { dangerText, distance, peopleText, PIN_DOUBT, placeName, typeName } from '../lib/words'
import { ReadAloud } from './ReadAloud'
import { RoadsOnTheWay } from './RoadsOnTheWay'
import styles from './Job.module.css'

/** What it is and where. The first thing anyone needs, the same on every screen. */
export function JobFacts({ job, canRead = false }: { job: Job; canRead?: boolean }) {
  const { words } = useCaller(job.id)
  const { trapped = false, injured = false } = job.people ?? {}
  // That people are trapped or hurt says it already.
  const isBad = job.severity === 'high' && !trapped && !injured
  return (
    <>
      <div className={styles.title}>
        <h1 className={styles.what}>{typeName(job.type)}</h1>
        {isBad && <p className={styles.bad}>{t('Very serious')}</p>}
        {canRead && <ReadAloud job={job} />}
      </div>
      <PeopleAtRisk job={job} />
      <PlaceOf incident={job} />
      <RoadsOnTheWay job={job} />
      {words && <p className={styles.near}>{t('Caller: “{words}”', { words })}</p>}
    </>
  )
}

export function PlaceOf({ incident }: { incident: Incident }) {
  const here = useMyPlace()
  const { location, pin } = incident
  // The middle of the town says nothing about how far it is.
  const km = here && location && pin !== 'town' ? kmBetween(here, location) : null
  return (
    <div className={styles.place}>
      <p className={styles.where}>{placeName(incident)}</p>
      {incident.pin !== 'exact' && (
        <p className={styles.doubt}>
          <MapPinOff size={22} strokeWidth={2.4} aria-hidden="true" />
          <span>{t(PIN_DOUBT[incident.pin])}</span>
        </p>
      )}
      {incident.landmark && (
        <p className={styles.near}>{t('Near: {place}', { place: incident.landmark })}</p>
      )}
      {km !== null && (
        <p className={`${styles.soft ?? ''} ${styles.far ?? ''}`}>
          {t('{distance} from you in a straight line', { distance: distance(km) })}
        </p>
      )}
    </div>
  )
}

function PeopleAtRisk({ job: { people } }: { job: Job }) {
  if (!people) return null
  const isDanger = people.trapped || people.injured
  const details = peopleText(people)
  return (
    <Notice
      className={`${styles.people ?? ''} ${isDanger ? (styles.danger ?? '') : ''}`}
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
