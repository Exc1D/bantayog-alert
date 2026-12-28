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
import { useReach, type Reachable } from '../data/Reach'
import { useMe, type Duty, type Me } from '../data/useMe'
import type { Line } from '../data/useOpenJobs'
import { useNow } from '../hooks/useNow'
import { useOfficialAlerts } from '../hooks/useOfficialAlerts'
import { useOffice } from '../hooks/useOffice'
import { ago } from '../lib/words'
import { Held, held } from '../job/Held'
import { JobScreen } from '../job/JobScreen'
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
  const { me, setDuty, isRefused } = useMe(uid)
  const { line } = useJobs()
  const { state: reach, turnOn } = useReach()
  const office = useOffice(me?.townId)
  return (
    <Frame>
      <JustNow />
      <Reachability me={me} line={line} reach={reach} onTurnOn={turnOn} setDuty={setDuty} />
      {isRefused && (
        <Notice tone="risk" icon={CloudOff} role="alert">
          The office did not get your change. Try again, or call them.
        </Notice>
      )}
      <ButtonLink start look="call" icon={Phone} href={`tel:${office.phone}`}>
        Call {office.name}
      </ButtonLink>
      <LatestWarning />
      <Button start icon={Eye} onClick={() => void navigate('/report')}>
        I see an emergency
      </Button>
    </Frame>
  )
}

/** The end of the last job: still to be undone, still to be sent, or refused. */
function JustNow() {
  const { open, loose, know } = useJobs()
  const now = useNow(1_000)
  const all = [...open.flatMap((job) => [...job.waiting, ...job.refused]), ...loose]
  const recent = held(all, now)
  const refused = all.filter(({ isRefused }) => isRefused)
  return (
    <>
      <Held saved={recent} />
      <Waiting saved={all.filter(({ isRefused }) => !isRefused)} now={now} />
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
  title: string
  text: string
  fix?: string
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

const OFF: Record<Exclude<Duty, 'available'>, string> = {
  on_break: 'You are on a break',
  off_duty: 'You are off duty',
  unavailable: 'You said you cannot go',
}

function problemOf(me: Me | null, line: Line, reach: Reachable): Problem | null {
  if (me && me.duty !== 'available') {
    return {
      ...{ icon: Moon, title: OFF[me.duty], text: 'The office cannot send you.' },
      fix: "I'm ready again",
    }
  }
  if (line === 'lost') {
    return {
      ...{ icon: CloudOff, title: 'No signal' },
      text: 'The office cannot reach this phone. Move to where there is signal, or call them.',
    }
  }
  return reach === 'yes' || reach === 'checking' ? null : NO_ALERTS[reach]
}

const CHECKING: Problem = { icon: LoaderCircle, title: 'Checking…', text: 'One moment.' }
const READY: Problem = {
  ...{ icon: CircleCheck, title: 'You can be called' },
  text: 'No job now. This phone rings when the office needs you. Keep its sound on.',
}

interface ReachabilityProps {
  me: Me | null
  line: Line
  reach: Reachable
  onTurnOn: () => void
  setDuty: (duty: Duty, reason?: string) => void
}

const NOT_READY = `${styles.state ?? ''} ${styles.unreachable ?? ''}`
const NotSaved = () => <p className={styles.soft}>The office does not know this yet.</p>

/** Never "you can be called" before the phone, the line and the office all say so. */
function stateOf(me: Me | null, line: Line, reach: Reachable): Problem {
  const isChecking = !me || reach === 'checking' || line !== 'live'
  return problemOf(me, line, reach) ?? (isChecking ? CHECKING : READY)
}

function Reachability({ me, line, reach, onTurnOn, setDuty }: ReachabilityProps) {
  const { icon: Icon, title, text, fix } = stateOf(me, line, reach)
  const isOff = me !== null && me.duty !== 'available'
  return (
    <>
      <section className={title === READY.title ? styles.state : NOT_READY} role="status">
        <Icon size={56} strokeWidth={2.2} aria-hidden="true" />
        <h1>{title}</h1>
        <p className={styles.text}>{text}</p>
        {me?.isSaved === false && <NotSaved />}
        {fix && (
          <Button
            look="go"
            icon={isOff ? Power : Bell}
            onClick={() => {
              if (isOff) setDuty('available')
              else onTurnOn()
            }}
          >
            {fix}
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
        I can&apos;t be sent now
      </Button>
      {isAsking && (
        <Sheet
          title="Why not?"
          onClose={() => {
            setIsAsking(false)
          }}
        >
          <Choices
            words={Object.keys(PAUSES)}
            onPick={(reason) => {
              setDuty(PAUSES[reason] ?? 'unavailable', reason)
              setIsAsking(false)
            }}
          />
        </Sheet>
      )}
    </>
  )
}

const PAUSES: Record<string, Duty> = {
  'On a break': 'on_break',
  'My shift is over': 'off_duty',
  'Busy with other work': 'unavailable',
  'Sick or hurt': 'unavailable',
}

const DAY_MS = 86_400_000

function LatestWarning() {
  const { alerts } = useOfficialAlerts()
  const now = useNow()
  const latest = alerts[0]
  if (!latest || now - latest.publishedAtMillis > DAY_MS) return null
  return (
    <Link to="/alerts">
      <Notice tone="warn" icon={Bell}>
        <strong>Warning, {ago(latest.publishedAtMillis, now)}</strong>
        <p className={styles.text}>{latest.message}</p>
      </Notice>
    </Link>
  )
}
