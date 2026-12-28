import { useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Check, ChevronRight, Megaphone, Phone, Siren } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink } from '../components/ui'
import { useJobs, type JobNow } from '../data/Jobs'
import { isWorking } from '../data/job'
import { useOffice } from '../hooks/useOffice'
import { beep } from '../lib/alarm'
import { recall, remember } from '../lib/remember'
import { newsText } from '../lib/words'
import { CallScreen } from './CallScreen'
import { EndedScreen } from './EndedScreen'
import { JobFacts } from './JobFacts'
import { sosState } from './sos'
import styles from './Job.module.css'

const seenStore = (jobId: string) => `news:${jobId}`
const hasUnseenNews = ({ id, news }: JobNow) =>
  news !== undefined && news.at > Number(recall(seenStore(id)))

/**
 * What must not be missed takes the whole screen, whatever page is open: a call,
 * a job that is off, a place that changed. One at a time, and never over an SOS.
 */
export function Interrupts({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { open, ended } = useJobs()
  if (pathname.endsWith('/sos')) return children

  const working = open.filter(({ now }) => isWorking(now))
  const call = open.find(({ now }) => now === 'asked')
  const off = ended[0]
  const changed = working.find(hasUnseenNews)
  // On a job, another call shows as a bar: it must not hide the way out of a flood.
  if (call && working.length === 0) return <CallScreen key={call.id} job={call} />
  if (off) return <EndedScreen key={off.id} job={off} />
  if (changed) return <NewsScreen key={changed.id} job={changed} />
  return (
    <div className={styles.whole}>
      <SosBar jobs={working} />
      {children}
    </div>
  )
}

function NewsScreen({ job }: { job: JobNow }) {
  const { tell } = useJobs()
  const office = useOffice(job.townId)
  const { at = 0, what = [] } = job.news ?? {}
  useEffect(beep, [at])
  const [first = '', ...more] = newsText(what)
  return (
    <div className={styles.screen}>
      <StatusBar />
      <div className={`${styles.banner ?? ''} ${styles.changed ?? ''}`} role="alert">
        <Megaphone size={28} aria-hidden="true" />
        <span>
          {first}
          {more.map((line) => (
            <span key={line} className={styles.more}>
              {line}
            </span>
          ))}
        </span>
      </div>
      <main className={styles.body}>
        <JobFacts job={job} />
        <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
          Call {office.name}
        </ButtonLink>
      </main>
      <div className={styles.dock}>
        <Button
          look="go"
          icon={Check}
          onClick={() => {
            remember(seenStore(job.id), at)
            // The office sees that it reached them.
            tell(job.id, [{ kind: 'say', text: `Seen: ${first.toLowerCase()}` }])
          }}
        >
          I saw this
        </Button>
      </div>
    </div>
  )
}

const SOS_BAR = {
  sending: 'Your SOS is NOT SENT yet',
  open: 'The office has your SOS',
  answered: 'The office answered your SOS',
}

function SosBar({ jobs }: { jobs: JobNow[] }) {
  return jobs.map((job) => {
    const state = sosState(job)
    if (state === 'none') return null
    return (
      <Link
        key={job.id}
        to={`/dispatches/${job.id}/sos`}
        className={`${styles.other ?? ''} ${styles.ringing ?? ''}`}
        role="alert"
      >
        <Siren size={24} aria-hidden="true" />
        <span>{SOS_BAR[state]}</span>
        <ChevronRight size={24} aria-hidden="true" />
      </Link>
    )
  })
}
