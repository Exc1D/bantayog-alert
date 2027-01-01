import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { BellRing, ChevronRight, ListChecks } from 'lucide-react'
import { useJobs } from '../data/Jobs'
import { isWorking, type JobNow } from '../data/job'
import { ring } from '../lib/alarm'
import { t } from '../lib/language'
import { dangerText, placeName, stageName, typeName } from '../lib/words'
import styles from './Job.module.css'

/** They have to choose between this call and the job in hand, so the danger comes first. */
function danger({ people }: JobNow): string {
  return people && (people.trapped || people.injured) ? `: ${dangerText(people)}` : ''
}

function JobBar({ job, isCall = false }: { job: JobNow; isCall?: boolean }) {
  const Icon = isCall ? BellRing : ListChecks
  return (
    <Link
      to={`/dispatches/${job.id}`}
      className={`${styles.other ?? ''} ${isCall ? (styles.ringing ?? '') : ''}`}
    >
      <Icon size={24} aria-hidden="true" />
      <span>
        <strong className={styles.first}>
          {isCall ? (
            <>
              {t('Another call')}
              {danger(job)}
            </>
          ) : (
            stageName(job.now)
          )}
        </strong>{' '}
        {typeName(job.type)}, {placeName(job)}
      </span>
      <ChevronRight size={24} aria-hidden="true" />
    </Link>
  )
}

/** The other jobs they said yes to. */
export function OtherJobs({ job }: { job: JobNow }) {
  const others = useJobs().open.filter(({ id, now }) => id !== job.id && isWorking(now))
  return others.map((other) => <JobBar key={other.id} job={other} />)
}

const RING_AGAIN_MS = 20_000
/** Twice, because the first time it is still rising. */
const TIMES = 2

/**
 * While on one job, another call can come. On every page, and again and again until
 * it is opened, but never over the whole screen: that could hide the way out of a flood.
 */
export function OtherCalls() {
  const { pathname } = useLocation()
  const { open } = useJobs()
  const isBusy = open.some(({ now }) => isWorking(now))
  const calls = open.filter(({ id, now }) => now === 'asked' && !pathname.endsWith(`/${id}`))
  const count = isBusy ? calls.length : 0

  useEffect(() => {
    if (count === 0) return
    let stop = ring(TIMES)
    const timer = setInterval(() => {
      stop()
      stop = ring(TIMES)
    }, RING_AGAIN_MS)
    return () => {
      clearInterval(timer)
      stop()
    }
  }, [count])

  return count > 0 && calls.map((call) => <JobBar key={call.id} job={call} isCall />)
}
