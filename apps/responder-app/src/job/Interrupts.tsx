import { useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Check, ChevronRight, Megaphone, Phone, Siren } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { ButtonLink, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { isWorking, type Job, type JobNow } from '../data/job'
import { useOffice } from '../hooks/useOffice'
import { beep } from '../lib/alarm'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { recall, remember } from '../lib/remember'
import { newsText } from '../lib/words'
import { CallScreen } from './CallScreen'
import { EndedScreen } from './EndedScreen'
import { JobFacts } from './JobFacts'
import { OtherCalls } from './OtherJobs'
import { sosState, type SosState } from './sos'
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
  return (
    <div className={styles.whole}>
      <SosBar />
      <OtherCalls />
      {whole(open, ended[0]) ?? children}
    </div>
  )
}

function whole(open: JobNow[], off: Job | undefined): ReactNode {
  const working = open.filter(({ now }) => isWorking(now))
  const call = open.find(({ now }) => now === 'asked')
  const changed = working.find(hasUnseenNews)
  if (call && working.length === 0) return <CallScreen key={call.id} job={call} />
  if (off) return <EndedScreen key={off.id} job={off} />
  return changed ? <NewsScreen key={changed.id} job={changed} /> : null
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
          {t('Call {office}', { office: translated(office.name) })}
        </ButtonLink>
      </main>
      <div className={styles.dock}>
        <SteadyButton
          look="go"
          icon={Check}
          onClick={() => {
            remember(seenStore(job.id), at)
            // The office sees that it reached them.
            tell(job.id, [{ kind: 'seen', newsAt: at }])
          }}
        >
          {t('I saw this')}
        </SteadyButton>
      </div>
    </div>
  )
}

const SOS_BAR: Record<Exclude<SosState, 'none'>, Words> = {
  sending: 'Your SOS is NOT SENT yet',
  refused: 'The office did NOT get your SOS',
  open: 'The office has your SOS',
  answered: 'The office answered your SOS',
}

/** On every page, also when the job itself is over. */
function SosBar() {
  return useJobs().sos.map((job) => {
    const state = sosState(job)
    if (state === 'none') return null
    return (
      <Link
        key={job.id}
        to={`/dispatches/${job.id}/sos`}
        className={`${styles.other ?? ''} ${styles.ringing ?? ''}`}
      >
        <Siren size={24} aria-hidden="true" />
        <span role="alert">{t(SOS_BAR[state])}</span>
        <ChevronRight size={24} aria-hidden="true" />
      </Link>
    )
  })
}
