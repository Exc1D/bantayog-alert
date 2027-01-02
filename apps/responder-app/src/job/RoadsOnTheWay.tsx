import { useEffect } from 'react'
import { Ban } from 'lucide-react'
import type { ClosedRoad } from '@bantayog/shared-validators'
import type { Job } from '../data/job'
import { useNow } from '../hooks/useNow'
import { roadWords, useRoadsOnTheWay } from '../hooks/useClosedRoads'
import { keepBeeping } from '../lib/alarm'
import styles from './Job.module.css'

const keyOf = ({ id, state }: ClosedRoad) => `${id}:${state}`
/** Each closed road sounds once, however often this page opens. */
const heard = new Set<string>()

/** They may be driving, with the phone beside the wheel. */
export function RoadsOnTheWay({ job }: { job: Job }) {
  const now = useNow()
  const roads = useRoadsOnTheWay(job)
  const keys = roads.map(keyOf).join()
  const isDriving = job.stage === 'on_the_way'
  useEffect(() => {
    const fresh = keys.split(',').filter((key) => key && !heard.has(key))
    fresh.forEach((key) => heard.add(key))
    return isDriving && fresh.length > 0 ? keepBeeping(1) : undefined
  }, [keys, isDriving])
  return (
    <div role="status">
      {roads.map((road) => (
        <p key={road.id} className={styles.doubt}>
          <Ban size={22} strokeWidth={2.4} aria-hidden="true" />
          <span>
            {roadWords(road, now)}
            {road.note && `. ${road.note}`}
          </span>
        </p>
      ))}
    </div>
  )
}
