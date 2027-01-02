import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Check,
  ChevronRight,
  CircleSlash2,
  MapPin,
  Megaphone,
  Navigation,
  Phone,
  Siren,
} from 'lucide-react'
import { CameraBar, useCameraScreen } from '../camera/CameraScreens'
import { StatusBar } from '../components/StatusBar'
import { ButtonLink, SteadyButton } from '../components/ui'
import { UNDO_MS, useJobs } from '../data/Jobs'
import { isWorking, type Job, type JobNow } from '../data/job'
import type { Update } from '../data/outbox'
import { useOffice } from '../hooks/useOffice'
import { keepBeeping } from '../lib/alarm'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { AT_NEW_PLACE, newsText, placeName, stageName, TO_NEW_PLACE, typeName } from '../lib/words'
import { goToNewPlace, heldThere } from './new-place'
import { AskBar, AskScreen } from './AskScreen'
import { CallScreen } from './CallScreen'
import { EndedScreen } from './EndedScreen'
import { JobFacts } from './JobFacts'
import { JustTold } from './Held'
import { OtherCalls } from './OtherJobs'
import { PlaceClosed } from './PlaceClosed'
import { useRollCall } from './RollCall'
import { RoadJustClosed } from './RoadsOnTheWay'
import { RouteLink } from './RouteLink'
import { hasUnseenNews, rememberSeen } from './seen-news'
import { isUnsent, saidSafe, sosState, type SosState } from './sos'
import { SosButton } from './SosButton'
import { SosHoldProvider } from './SosHold'
import styles from './Job.module.css'

/**
 * What must not be missed takes the whole screen, whatever page is open: a call,
 * a job that is off, a place that changed. One at a time, and never over an SOS.
 * A question is only a bar on top: they open it when they have the time.
 */
export function Interrupts({ children }: { children: ReactNode }) {
  return (
    <SosHoldProvider>
      <OnTop>{children}</OnTop>
    </SosHoldProvider>
  )
}

const isOnSos = (pathname: string, own: Job[]) =>
  own.some(({ id }) => pathname === `/dispatches/${id}/sos`)

function OnTop({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { open, ended, sos } = useJobs()
  const old = ended.filter((off) => isOldNews(off, open))
  const urgent = whole(
    open,
    ended.filter((off) => !old.includes(off)),
  )
  // Only their own SOS. The one in practice must not keep a real call away.
  const isSosPage = isOnSos(pathname, [...open, ...sos])
  const { whole: camera, lock } = useCameraScreen(isSosPage || urgent !== null)
  const question = useQuestions()
  const oldNews = useOldNews(old)
  const page = (
    <div className={styles.whole}>
      <SosBar />
      <OtherCalls />
      {!urgent && <CanWait question={question.waiting} oldNews={oldNews.waiting} />}
      <JustTold />
      {urgent ?? oldNews.reading ?? question.answering ?? children}
    </div>
  )
  return (
    <>
      {isSosPage ? children : (camera ?? page)}
      {lock}
    </>
  )
}

/** Four bars leave no room for the job. A call and an SOS come first, what is old waits. */
function CanWait({ question, oldNews }: { question: ReactNode; oldNews: ReactNode }) {
  const { open, sos } = useJobs()
  const isCrowded = sos.length > 0 || open.some(({ now }) => now === 'asked')
  return (
    <>
      {question}
      {!isCrowded && <PlaceClosed />}
      <RoadJustClosed />
      {!isCrowded && oldNews}
      <CameraBar isShort={isCrowded} />
    </>
  )
}

/** What everybody is asked comes before what only they are asked. */
function useQuestions(): { waiting: ReactNode; answering?: ReactNode } {
  const toAll = useRollCall()
  const toMe = useQuestion()
  return {
    waiting: (
      <>
        {toAll.waiting}
        {toMe.waiting}
      </>
    ),
    answering: toAll.answering ?? toMe.answering,
  }
}

/** A bar on top until they open it, and then the question in place of the page. */
function useQuestion(): { waiting?: ReactNode; answering?: ReactNode } {
  const { ask } = useJobs()
  const [openId, setOpenId] = useState<string | null>(null)
  if (!ask) return {}
  const open = (id: string | null) => () => {
    setOpenId(id)
  }
  return ask.id === openId
    ? { answering: <AskScreen key={ask.id} ask={ask} onClose={open(null)} /> }
    : { waiting: <AskBar key={ask.id} ask={ask} onOpen={open(ask.id)} /> }
}

/** When they last said that they are on this job. The office may not have the yes yet. */
const lastYes = ({ sentAt, changedAt, waiting }: JobNow) =>
  Math.max(
    sentAt,
    changedAt,
    ...waiting.map(({ at, update }) => (update.kind === 'accept' ? at : 0)),
  )

/**
 * They said yes to another job after this one was off. "Stop if you are on the way" over
 * that job would stop the team that somebody else waits for.
 */
const isOldNews = (off: Job, open: JobNow[]) =>
  open.some((job) => isWorking(job.now) && lastYes(job) > off.changedAt)

/** One bar for all of them, and one page when they tap it. */
function useOldNews(old: Job[]): { waiting: ReactNode; reading?: ReactNode } {
  const [isReading, setIsReading] = useState(false)
  // They were reading, and the job in hand was off. The next job must not open under it.
  if (old.length === 0 && isReading) setIsReading(false)
  if (isReading) return { waiting: null, reading: offPage(old) }
  const [first] = old
  if (!first) return { waiting: null }
  const words = `${typeName(first.type)}, ${placeName(first)}`
  return {
    waiting: (
      <button
        type="button"
        className={`${styles.other ?? ''} ${styles.strip ?? ''}`}
        onClick={() => {
          setIsReading(true)
        }}
      >
        <CircleSlash2 size={24} aria-hidden="true" />
        <span>
          <strong className={styles.first}>
            {old.length > 1 ? t('{n} old jobs are off', { n: old.length }) : stageName(first.stage)}
          </strong>
          {old.length === 1 && ` ${words}`}
        </span>
        <ChevronRight size={24} aria-hidden="true" />
      </button>
    ),
  }
}

/** News that comes in while they read is new news: a tap for the first must not count for it. */
const newsKey = ({ id, news }: JobNow) => `${id}:${String(news?.at)}`

/** One more that is off is news again: it sounds, and a tap for the page before does not count. */
function offPage([first, ...more]: Job[]): ReactNode {
  if (!first) return null
  const key = [first, ...more].map(({ id }) => id).join(' ')
  return <EndedScreen key={key} jobs={[first, ...more]} />
}

function whole(open: JobNow[], off: Job[]): ReactNode {
  const working = open.filter(({ now }) => isWorking(now))
  const call = open.find(({ now }) => now === 'asked')
  const changed = working.find(hasUnseenNews)
  if (call && working.length === 0) return <CallScreen key={call.id} job={call} />
  if (off.length > 0) return offPage(off)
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
      <div className={styles.banner} role="alert">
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
  return (more: Update[] = [], options: { undoFor?: number } = {}) => {
    rememberSeen(job.id, at)
    tell(job.id, [{ kind: 'seen', newsAt: at }, ...more], options)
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
  const { undo } = useJobs()
  // They stand at the old place, and the app would go on saying "at the scene".
  const isAtOld = job.now === 'at_scene'
  const goThere = () => {
    if (isAtOld) {
      // It was about the place before this one.
      undo(heldThere(job, Date.now()))
      goToNewPlace(job)
    }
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

/** Taken back, it was never tapped: the question is there again, and the office heard nothing. */
function AlreadyThere({ job }: { job: JobNow }) {
  const saw = useSaw(job)
  return (
    <SteadyButton
      icon={MapPin}
      onClick={() => {
        saw([{ kind: 'say', text: AT_NEW_PLACE }], { undoFor: UNDO_MS })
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

/** That it got there is not enough: until a person has opened it, nobody is helping. */
const isUnopened = (job: JobNow, state: SosState) =>
  state === 'open' && job.sosSeenAt === undefined && !saidSafe(job)

function sosBar(
  job: JobNow,
  state: Exclude<SosState, 'none'>,
): [words: Words, look?: string | undefined] {
  if (isUnsent(state)) return [SOS_BAR[state], styles.unsent]
  if (isUnopened(job, state)) return ['Nobody has opened your SOS yet', styles.ringing]
  const isOpened = state === 'open' && job.sosSeenAt !== undefined
  return [isOpened ? 'Somebody has opened your SOS' : SOS_BAR[state]]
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
    const [words, look = ''] = sosBar(job, state)
    return (
      <Link
        key={job.id}
        to={`/dispatches/${job.id}/sos`}
        className={`${styles.other ?? ''} ${look}`}
        aria-label={t(words)}
      >
        <Siren size={24} aria-hidden="true" />
        <span role="alert">{t(words)}</span>
        <ChevronRight size={24} aria-hidden="true" />
      </Link>
    )
  })
}
