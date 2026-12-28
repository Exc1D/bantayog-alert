import { useEffect, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Check, ChevronRight, MapPin, Megaphone, Navigation, Phone, Siren } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { ButtonLink, SteadyButton } from '../components/ui'
import { UNDO_MS, useJobs } from '../data/Jobs'
import { isWorking, type Job, type JobNow } from '../data/job'
import type { Update } from '../data/outbox'
import { useOffice } from '../hooks/useOffice'
import { keepBeeping } from '../lib/alarm'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { recall, remember } from '../lib/remember'
import { AT_NEW_PLACE, newsText, TO_NEW_PLACE } from '../lib/words'
import { goToNewPlace } from './new-place'
import { CallScreen } from './CallScreen'
import { EndedScreen } from './EndedScreen'
import { JobFacts } from './JobFacts'
import { JustTold } from './Held'
import { OtherCalls } from './OtherJobs'
import { RouteLink } from './RouteLink'
import { sosState, type SosState } from './sos'
import { SosButton } from './SosButton'
import { SosHoldProvider } from './SosHold'
import styles from './Job.module.css'

const seenStore = (jobId: string) => `news:${jobId}`
const hasUnseenNews = ({ id, news }: JobNow) =>
  news !== undefined && news.at > Number(recall(seenStore(id)))

/**
 * What must not be missed takes the whole screen, whatever page is open: a call,
 * a job that is off, a place that changed. One at a time, and never over an SOS.
 */
export function Interrupts({ children }: { children: ReactNode }) {
  return (
    <SosHoldProvider>
      <OnTop>{children}</OnTop>
    </SosHoldProvider>
  )
}

function OnTop({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { open, ended } = useJobs()
  if (pathname.endsWith('/sos')) return children
  return (
    <div className={styles.whole}>
      <SosBar />
      <OtherCalls />
      <JustTold />
      {whole(open, ended[0]) ?? children}
    </div>
  )
}

/** News that comes in while they read is new news: a tap for the first must not count for it. */
const newsKey = ({ id, news }: JobNow) => `${id}:${String(news?.at)}`

function whole(open: JobNow[], off: Job | undefined): ReactNode {
  const working = open.filter(({ now }) => isWorking(now))
  const call = open.find(({ now }) => now === 'asked')
  const changed = working.find(hasUnseenNews)
  if (call && working.length === 0) return <CallScreen key={call.id} job={call} />
  if (off) return <EndedScreen key={off.id} job={off} />
  return changed ? <NewsScreen key={newsKey(changed)} job={changed} /> : null
}

function NewsScreen({ job }: { job: JobNow }) {
  const office = useOffice(job.townId)
  const { at = 0, what = [] } = job.news ?? {}
  useEffect(keepBeeping, [at])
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
        {what.includes('place') ? <NewPlace job={job} /> : <JustSeen job={job} />}
      </div>
    </div>
  )
}

/** Tells the office that the news reached them, and what they do now. */
function useSaw(job: JobNow) {
  const { tell } = useJobs()
  const at = job.news?.at ?? 0
  return (more: Update[] = []) => {
    remember(seenStore(job.id), at)
    tell(job.id, [{ kind: 'seen', newsAt: at }, ...more])
  }
}

function JustSeen({ job }: { job: JobNow }) {
  const saw = useSaw(job)
  return (
    <div className={styles.two}>
      <SteadyButton
        look="go"
        icon={Check}
        onClick={() => {
          saw()
        }}
      >
        {t('I saw this')}
      </SteadyButton>
      <SosButton job={job} />
    </div>
  )
}

/** The map app still leads to the old place. Whoever opens it here is going to the new one. */
function NewPlace({ job }: { job: JobNow }) {
  const saw = useSaw(job)
  // They stand at the old place, and the app would go on saying "at the scene".
  const isAtOld = job.now === 'at_scene'
  const goThere = () => {
    if (isAtOld) goToNewPlace(job)
    saw(isAtOld ? [{ kind: 'say', text: TO_NEW_PLACE }] : [])
  }
  return (
    <>
      <div className={styles.two}>
        <SteadyButton look="go" icon={isAtOld ? Navigation : Check} onClick={goThere}>
          {isAtOld ? t("I'm going there") : t('I saw this')}
        </SteadyButton>
        <RouteLink job={job} name="Route to the new place" words="Route" onOpen={goThere} />
      </div>
      <div className={isAtOld ? styles.two : styles.stack}>
        {isAtOld && <AlreadyThere job={job} />}
        <SosButton job={job} />
      </div>
    </>
  )
}

function AlreadyThere({ job }: { job: JobNow }) {
  const { tell } = useJobs()
  const saw = useSaw(job)
  return (
    <SteadyButton
      icon={MapPin}
      onClick={() => {
        // Until it counts, and after an undo, "I'm here" is what comes next.
        goToNewPlace(job)
        saw()
        tell(job.id, [{ kind: 'say', text: AT_NEW_PLACE }], { undoFor: UNDO_MS })
      }}
    >
      {t('I am there already')}
    </SteadyButton>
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
  const { sos, open } = useJobs()
  const isWorkingNow = open.some(({ now }) => isWorking(now))
  return sos.map((job) => {
    const state = sosState(job)
    if (state === 'none') return null
    // The answer about an old job can wait until this one is over.
    if (state === 'answered' && isWorkingNow && !isWorking(job.now)) return null
    return (
      <Link
        key={job.id}
        to={`/dispatches/${job.id}/sos`}
        className={`${styles.other ?? ''} ${styles.ringing ?? ''}`}
        aria-label={t(SOS_BAR[state])}
      >
        <Siren size={24} aria-hidden="true" />
        <span role="alert">{t(SOS_BAR[state])}</span>
        <ChevronRight size={24} aria-hidden="true" />
      </Link>
    )
  })
}
