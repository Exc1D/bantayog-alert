import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { BellRing, ChevronRight, ListChecks } from 'lucide-react'
import { useJobs, type JobNow } from '../data/Jobs'
import { isWorking } from '../data/job'
import { ring } from '../lib/alarm'
import { placeName, STAGE_NAME, typeName } from '../lib/words'
import styles from './Job.module.css'

/** While on one job, another can come. It never takes the screen away. */
export function OtherJobs({ job }: { job: JobNow }) {
  const { open } = useJobs()
  const others = open.filter(({ id, now }) => id !== job.id && (now === 'asked' || isWorking(now)))
  const calls = others.filter(({ now }) => now === 'asked').length

  useEffect(() => (calls > 0 ? ring(1) : undefined), [calls])

  return others.map((other) => {
    const isCall = other.now === 'asked'
    const Icon = isCall ? BellRing : ListChecks
    return (
      <Link
        key={other.id}
        to={`/dispatches/${other.id}`}
        className={`${styles.other ?? ''} ${isCall ? (styles.ringing ?? '') : ''}`}
      >
        <Icon size={24} aria-hidden="true" />
        <span>
          {isCall ? 'Another call' : STAGE_NAME[other.now]}: {typeName(other.type)},{' '}
          {placeName(other)}
        </span>
        <ChevronRight size={24} aria-hidden="true" />
      </Link>
    )
  })
}
