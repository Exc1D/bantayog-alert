import { Flag } from 'lucide-react'
import type { Stage } from '../data/job'
import { rideOf } from './my-ride'
import { Ride } from './Ride'
import styles from './Station.module.css'

/** Where they are on the way, without reading. The line above it says it in words. */
export function Road({ at }: { at: Stage }) {
  return (
    <div className={styles.road} aria-hidden="true">
      <span className={styles.stop} />
      <span className={styles.stop} />
      <Flag size={24} className={styles.flag} />
      <span className={styles.onRoad} data-at={at}>
        <Ride ride={rideOf()} />
      </span>
    </div>
  )
}
