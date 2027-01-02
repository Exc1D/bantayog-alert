import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bell,
  BellOff,
  CircleCheck,
  CloudOff,
  Coffee,
  Eye,
  LoaderCircle,
  Moon,
  Phone,
  Power,
  type LucideIcon,
} from 'lucide-react'
import { Button, ButtonLink, Choices, Notice, Sheet } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { isWorking } from '../data/job'
import { backAt, lastJob } from '../data/seen-jobs'
import { useReach, type Reachable } from '../data/Reach'
import { useMe, type Duty, type Me } from '../data/useMe'
import type { Line } from '../data/useOpenJobs'
import { useNow } from '../hooks/useNow'
import {
  byDanger,
  factsOf,
  headlineOf,
  isFor,
  isOver,
  useOfficialAlerts,
  type OfficialAlertItem,
} from '../hooks/useOfficialAlerts'
import { useTownNow } from '../hooks/useTownNow'
import { useOffice } from '../hooks/useOffice'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { recall } from '../lib/remember'
import { rideOf } from '../station/my-ride'
import { Station, type StationMood } from '../station/Station'
import { townsText } from '../lib/towns'
import { ago } from '../lib/words'
import { Held, LastTold, useHeld } from '../job/Held'
import { JobScreen } from '../job/JobScreen'
import { SosButton } from '../job/SosButton'
import { PhotosLeft } from '../job/PhotosLeft'
import { Refused, Waiting } from '../job/Updates'
import { Frame } from './Frame'
import styles from './Page.module.css'

/** On a job this is the job. Otherwise it answers one question: can I be called? */
export function NowPage({ uid }: { uid: string }) {
  const { open } = useJobs()
  const job = open.find(({ now }) => isWorking(now))
  return job ? <JobScreen key={job.id} job={job} /> : <NoJob uid={uid} />
}

function NoJob({ uid }: { uid: string }) {
  const navigate = useNavigate()
  const { me, setDuty, isKnown } = useMe(uid)
  const { line, open, sos } = useJobs()
  // Said, but it can still be taken back, or the office does not have it yet.
  const isEnding = open.some(({ now }) => now === 'finished' || now === 'stopped')
  const { state: reach, turnOn } = useReach()
  const office = useOffice(me?.townId)
  const last = lastJob(uid)
  return (
    <Frame foot={last && <SosButton job={last} />}>
      <JustNow uid={uid} />
      <Reachability
        {...{ me, isKnown, line, reach, setDuty }}
        isEnding={isEnding}
        onTurnOn={turnOn}
      />
      <WorstWarning />
      {/* Nobody jokes while somebody may be in danger. */}
      {sos.length === 0 && <Home known={{ me, isKnown, line, reach, isEnding }} uid={uid} />}
      <ButtonLink start look="call" icon={Phone} href={`tel:${office.phone}`}>
        {t('Call {office}', { office: translated(office.name) })}
      </ButtonLink>
      <Button start icon={Eye} onClick={() => void navigate('/report')}>
        {t('I see an emergency')}
      </Button>
    </Frame>
  )
}

/** The end of the last job: still to be undone, still to be sent, or refused. */
function JustNow({ uid }: { uid: string }) {
  const { open, loose, know } = useJobs()
  const now = useNow(1_000)
  const all = [...open.flatMap((job) => [...job.waiting, ...job.refused]), ...loose]
  const recent = useHeld()
  const refused = all.filter(({ isRefused }) => isRefused)
  return (
    <>
      <Held saved={recent} />
      <LastTold uid={uid} now={now} forMs={10 * 60_000} />
      <Waiting saved={all.filter(({ isRefused }) => !isRefused)} now={now} />
      <PhotosLeft now={now} />
      <Refused
        saved={refused}
        onKnow={() => {
          refused.forEach(({ dispatchId }) => {
            know(dispatchId)
          })
        }}
      />
    </>
  )
}

interface Problem {
  icon: LucideIcon
  title: Words
  text: Words
  fix?: Words
}

const NO_ALERTS: Record<Exclude<Reachable, 'yes' | 'checking'>, Problem> = {
  not_asked: {
    ...{ icon: BellOff, title: 'This phone will not ring yet' },
    ...{ text: 'Allow alerts, so the office can wake you.', fix: 'Turn on alerts' },
  },
  denied: {
    ...{ icon: BellOff, title: 'This phone will not ring' },
    text: "Alerts are blocked. Open this phone's settings, find this app, and allow notifications.",
    fix: 'I allowed it',
  },
  not_possible: {
    ...{ icon: BellOff, title: 'This phone will not ring' },
    text: 'On an iPhone: tap Share, then "Add to Home Screen", and open the app from there.',
  },
  broken: {
    ...{ icon: BellOff, title: 'This phone may not ring' },
    ...{ text: 'Alerts could not be set up. Keep the app open.', fix: 'Try again' },
  },
}

const OFF: Record<Exclude<Duty, 'available'>, Words> = {
  on_break: 'You are on a break',
  off_duty: 'You are off duty',
  unavailable: 'You said you cannot go',
}

type Known = Pick<ReachabilityProps, 'me' | 'isKnown' | 'isEnding' | 'line' | 'reach'>

function problemOf({ me, isKnown, isEnding, line, reach }: Known): Problem | null {
  if (me && me.duty !== 'available') {
    return {
      ...{ icon: Moon, title: OFF[me.duty] },
      text: isKnown
        ? 'The office cannot send you.'
        : 'The office does not know yet. They can still send you.',
      fix: "I'm ready again",
    }
  }
  if (line === 'lost') {
    return {
      ...{ icon: CloudOff, title: 'No signal' },
      text: 'The office cannot reach this phone. Move to where there is signal, or call them.',
    }
  }
  if (isEnding) return ENDING
  return reach === 'yes' || reach === 'checking' ? null : NO_ALERTS[reach]
}

const ENDING: Problem = {
  ...{ icon: LoaderCircle, title: 'Not free yet' },
  text: 'The office still has you on the last job.',
}
const CHECKING: Problem = { icon: LoaderCircle, title: 'Checking…', text: 'One moment.' }
const READY: Problem = {
  ...{ icon: CircleCheck, title: 'You can be called' },
  text: 'This phone rings when the office needs you. Keep its sound on.',
}

interface ReachabilityProps {
  me: Me | null
  /** The office has my last word about whether I can be sent. */
  isKnown: boolean
  isEnding: boolean
  line: Line
  reach: Reachable
  onTurnOn: () => void
  setDuty: (duty: Duty, reason?: string) => void
}

/** The body comes down slowly. For so long the first page offers rest, and not practice. */
const BACK_MS = 2 * 60 * 60_000

/** They finished a job a moment ago, or had to stop. */
function isJustBack(uid: string, now: number): boolean {
  return now - Number(recall(backAt(uid))) < BACK_MS
}

function moodOf(known: Known, isBack: boolean): StationMood {
  const { me } = known
  if (me && me.duty !== 'available') return 'resting'
  if (stateOf(known) === CHECKING || known.isEnding) return 'checking'
  if (problemOf(known)) return 'trouble'
  return isBack ? 'back' : 'ready'
}

function Home({ known, uid }: { known: Known; uid: string }) {
  const now = useNow()
  const { me } = known
  const { rollCall } = useJobs()
  // Nobody gets a dog's thoughts or a game while they wait for help.
  const needsHelp = rollCall?.state === 'help' || rollCall?.state === 'reached'
  const mood = needsHelp ? 'trouble' : moodOf(known, isJustBack(uid, now))
  return <Station mood={mood} ride={rideOf(me?.agency)} townId={me?.townId} now={now} />
}

const NOT_READY = `${styles.state ?? ''} ${styles.unreachable ?? ''}`

/** Never "you can be called" before the phone, the line and the office all say so. */
function stateOf(known: Known): Problem {
  const { me, line, reach } = known
  const isChecking = !me || reach === 'checking' || line !== 'live'
  return problemOf(known) ?? (isChecking ? CHECKING : READY)
}

function Reachability({ onTurnOn, setDuty, ...known }: ReachabilityProps) {
  const { me } = known
  const { icon: Icon, title, text, fix } = stateOf(known)
  const isOff = me !== null && me.duty !== 'available'
  return (
    <>
      <section className={title === READY.title ? styles.state : NOT_READY} role="status">
        <div className={styles.stateTitle}>
          <Icon size={36} strokeWidth={2.4} aria-hidden="true" />
          <h1>{t(title)}</h1>
        </div>
        <p className={styles.text}>{t(text)}</p>
        {fix && (
          <Button
            look="go"
            icon={isOff ? Power : Bell}
            onClick={() => {
              if (isOff) setDuty('available')
              else onTurnOn()
            }}
          >
            {t(fix)}
          </Button>
        )}
      </section>
      {me?.duty === 'available' && <Pause setDuty={setDuty} />}
    </>
  )
}

function Pause({ setDuty }: Pick<ReachabilityProps, 'setDuty'>) {
  const [isAsking, setIsAsking] = useState(false)
  return (
    <>
      <Button
        start
        icon={Coffee}
        onClick={() => {
          setIsAsking(true)
        }}
      >
        {t("I can't be sent now")}
      </Button>
      {isAsking && (
        <Sheet
          title={t('Why not?')}
          onClose={() => {
            setIsAsking(false)
          }}
        >
          <Choices
            words={PAUSES.map(([reason]) => reason)}
            onPick={(reason) => {
              setDuty(PAUSES.find(([one]) => one === reason)?.[1] ?? 'unavailable', reason)
              setIsAsking(false)
            }}
          />
        </Sheet>
      )}
    </>
  )
}

const PAUSES: [Words, Duty][] = [
  ['On a break', 'on_break'],
  ['My shift is over', 'off_duty'],
  ['Busy with other work', 'unavailable'],
  ['Sick or hurt', 'unavailable'],
]

const DAY_MS = 86_400_000

/**
 * Until the office says that it is over. A clock cannot know that, so after its end time
 * it stays one more day.
 */
const isKept = ({ overNote, endsAtMillis = Infinity }: OfficialAlertItem, now: number) =>
  overNote === undefined && now < endsAtMillis + DAY_MS

function WorstWarning() {
  const { alerts } = useOfficialAlerts()
  const now = useNow()
  const townId = useTownNow()
  const known = alerts.filter((alert) => isKept(alert, now))
  const here = known.filter((alert) => isFor(alert, townId))
  // "No classes" must not cover an order to leave, nor one whose time is up.
  const [worst, ...more] = (here.length > 0 ? here : known).sort(
    (a, b) => Number(isOver(a, now)) - Number(isOver(b, now)) || byDanger(a, b),
  )
  if (!worst) return null
  return (
    <Link to="/alerts">
      <Notice tone="warn" icon={Bell}>
        <strong>{t('Warning, {ago}', { ago: ago(worst.publishedAtMillis, now) })}</strong>
        <p className={styles.towns}>
          <strong>{headlineOf(worst)}</strong>
        </p>
        <p className={styles.towns}>{townsText(worst.affectedMunicipalityIds)}</p>
        {more.length > 0 && (
          <p className={styles.towns}>
            <strong>
              {more.length === 1 ? t('1 more warning') : t('{n} more warnings', { n: more.length })}
            </strong>
          </p>
        )}
        {factsOf(worst).map((fact) => (
          <p key={fact}>
            <strong>{fact}</strong>
          </p>
        ))}
        {isOver(worst, now) && (
          <p>{t('Its end time has passed. The office has not said that it is over.')}</p>
        )}
        <p className={`${styles.text ?? ''} ${styles.short ?? ''}`}>{worst.message}</p>
      </Notice>
    </Link>
  )
}
