import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Ban, ChevronRight } from 'lucide-react'
import type { ClosedRoad } from '@bantayog/shared-validators'
import { useJobs } from '../data/Jobs'
import { inHand, type Job } from '../data/job'
import { useNow } from '../hooks/useNow'
import { roadWithNote, roadWords, useRoadsOnTheWay } from '../hooks/useClosedRoads'
import { keepBeeping } from '../lib/alarm'
import { t } from '../lib/language'
import styles from './Job.module.css'

/** More lines push the address away. The newest one is the one that just sounded. */
const MOST_LINES = 2

/** They may be driving, with the phone beside the wheel: at most two lines, whatever is closed. */
export function RoadsOnTheWay({ job }: { job: Job }) {
  const now = useNow()
  const roads = useRoadsOnTheWay(job)
  const shown = roads.length > MOST_LINES ? roads.slice(0, 1) : roads
  const more = roads.length - shown.length
  return (
    <div role="status" className={styles.roads}>
      {shown.map((road) => (
        <p key={road.id} className={styles.doubt}>
          <Ban size={22} strokeWidth={2.4} aria-hidden="true" />
          <span>{roads.length === 1 ? roadWithNote(road, now) : roadWords(road, now)}</span>
        </p>
      ))}
      {more > 0 && (
        <Link to="/around#roads" className={styles.moreRoads}>
          {t('{n} more closed roads', { n: more })}
          <ChevronRight size={22} aria-hidden="true" />
        </Link>
      )}
    </div>
  )
}

const keyOf = ({ id, state }: ClosedRoad) => `${id}:${state}`
/** Each closed road sounds once, however often a page opens. */
const heard = new Set<string>()

/**
 * On every page, because they do not look at the job while they drive. The job itself
 * names the road, so the bar is only for the other pages.
 */
export function RoadJustClosed() {
  const now = useNow()
  const { open } = useJobs()
  const { pathname } = useLocation()
  const job = inHand(open)
  const isDriving = job?.now === 'on_the_way'
  const roads = useRoadsOnTheWay(isDriving ? job : undefined)
  const keys = roads.map(keyOf).join()
  const [read, setRead] = useState('')
  // The job names them, so there they are read.
  const isOnJob = pathname === '/' || pathname === `/dispatches/${job?.id ?? ''}`
  if (isOnJob && read !== keys) setRead(keys)
  useEffect(() => {
    const fresh = keys.split(',').filter((key) => key && !heard.has(key))
    if (fresh.length === 0) return
    fresh.forEach((key) => heard.add(key))
    return keepBeeping(1)
  }, [keys])
  const road = roads.find((one) => !read.split(',').includes(keyOf(one)))
  if (!road) return null
  return (
    <Link
      to="/"
      role="alert"
      className={`${styles.other ?? ''} ${styles.strip ?? ''} ${styles.roadAhead ?? ''}`}
    >
      <Ban size={24} aria-hidden="true" />
      <strong className={styles.first}>{roadWords(road, now)}</strong>
      <ChevronRight size={24} aria-hidden="true" />
    </Link>
  )
}
