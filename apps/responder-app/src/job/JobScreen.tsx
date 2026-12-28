import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CheckCheck,
  CloudOff,
  Flag,
  LoaderCircle,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  type LucideIcon,
} from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink, Choices, Notice, Sheet } from '../components/ui'
import { UNDO_MS, useJobs, type JobNow } from '../data/Jobs'
import type { Stage } from '../data/job'
import type { Update } from '../data/outbox'
import { useNow } from '../hooks/useNow'
import { useOffice } from '../hooks/useOffice'
import { useCallerPhone } from '../hooks/useCallerPhone'
import { directionsUrl } from '../lib/directions'
import { clock, FINISHES, STAGE_NAME } from '../lib/words'
import { Held, held } from './Held'
import { JobFacts } from './JobFacts'
import { OtherJobs } from './OtherJobs'
import { SosButton } from './SosButton'
import { OwnWords, TellSheet } from './TellSheet'
import { Refused, slow, Waiting } from './Updates'
import styles from './Job.module.css'

/** One screen from "yes" to "done". The next step is always the green button. */
export function JobScreen({ job }: { job: JobNow }) {
  const navigate = useNavigate()
  const { tell, know } = useJobs()
  const now = useNow(1_000)
  const [sheet, setSheet] = useState<'tell' | 'finish' | null>(null)

  const recent = held(job.waiting, now)
  const say = (update: Update) => {
    const canUndo = update.kind === 'stop' || update.kind === 'finish'
    tell(job.id, [update], canUndo ? { undoFor: UNDO_MS } : {})
  }
  const close = () => {
    setSheet(null)
  }
  return (
    <div className={styles.screen}>
      <StatusBar menu />
      <OtherJobs job={job} />
      <main className={styles.body}>
        <StageLine job={job} now={now} />
        <Refused
          saved={job.refused}
          onKnow={() => {
            know(job.id)
          }}
        />
        <JobFacts job={job} />
        <Reach key={job.id} job={job} />
        <Waiting saved={job.waiting} now={now} />
        <Told job={job} />
      </main>
      <div className={styles.dock}>
        {recent.length > 0 ? (
          <Held saved={recent} />
        ) : (
          <NextStep
            job={job}
            onFinish={() => {
              setSheet('finish')
            }}
          />
        )}
        <div className={styles.two}>
          <Button
            icon={MessageSquare}
            onClick={() => {
              setSheet('tell')
            }}
          >
            Tell the office
          </Button>
          <SosButton
            onSos={() => {
              // Asked twice, it is still one SOS.
              tell(job.id, [{ kind: 'sos' }])
              void navigate(`/dispatches/${job.id}/sos`)
            }}
          />
        </div>
      </div>
      {sheet === 'tell' && <TellSheet onTell={say} onClose={close} />}
      {sheet === 'finish' && (
        <Sheet title="How did it end?" onClose={close}>
          <FinishChoices
            onPick={(summary) => {
              say({ kind: 'finish', summary })
              close()
            }}
          />
        </Sheet>
      )}
    </div>
  )
}

function FinishChoices({ onPick }: { onPick: (summary: string) => void }) {
  return (
    <>
      <p className={styles.soft}>The caller is told this too.</p>
      <Choices words={FINISHES} onPick={onPick} />
      <OwnWords onDone={onPick} />
    </>
  )
}

const knownSince = (at: number) => `The office knows${at ? ` since ${clock(at)}` : ''}`

/** Where I stand, and whether the office knows it. */
function StageLine({ job, now: time }: { job: JobNow; now: number }) {
  const { now, stage, changedAt } = job
  const isKnown = now === stage
  const [Icon, words] = isKnown
    ? [CheckCheck, knownSince(changedAt)]
    : slow(job.waiting, time).length > 0
      ? [CloudOff, 'The office does not know yet']
      : [LoaderCircle, 'Sending…']
  return (
    <p className={`${styles.stage ?? ''} ${isKnown ? (styles.known ?? '') : ''}`} role="status">
      <Icon size={20} strokeWidth={2.6} aria-hidden="true" />
      <span>
        {STAGE_NAME[now]}. {words}
      </span>
    </p>
  )
}

/** Reads back what the office got, so nobody has to wonder. */
function Told({ job: { says, backupAt, backupWhat = 'more help' } }: { job: JobNow }) {
  if (!says && backupAt === undefined) return null
  return (
    <Notice tone="good" icon={CheckCheck} role="status">
      The office has this from you:
      <ul className={styles.said}>
        {backupAt !== undefined && (
          <li>
            You need: {backupWhat} ({clock(backupAt)})
          </li>
        )}
        {says && (
          <li>
            {says.text} ({clock(says.at)})
          </li>
        )}
      </ul>
    </Notice>
  )
}

function Reach({ job }: { job: JobNow }) {
  const office = useOffice(job.townId)
  const caller = useCallerPhone(job.id)
  const directions = directionsUrl(job)
  return (
    <div className={styles.tiles}>
      {directions && (
        <ButtonLink
          look="call"
          icon={Navigation}
          className={styles.tile}
          href={directions}
          target="_blank"
          rel="noreferrer"
        >
          Directions
        </ButtonLink>
      )}
      {caller && (
        <ButtonLink look="call" icon={Phone} className={styles.tile} href={`tel:${caller}`}>
          Call the caller
        </ButtonLink>
      )}
      <ButtonLink look="call" icon={Phone} className={styles.tile} href={`tel:${office.phone}`}>
        Call {office.phone === '911' ? '911' : 'the office'}
      </ButtonLink>
    </div>
  )
}

const STEPS: Partial<Record<Stage, { icon: LucideIcon; words: string }>> = {
  said_yes: { icon: Navigation, words: "I'm on my way" },
  on_the_way: { icon: MapPin, words: "I'm here" },
  at_scene: { icon: Flag, words: "I'm done here" },
}

function NextStep({ job, onFinish }: { job: JobNow; onFinish: () => void }) {
  const { tell } = useJobs()
  const step = STEPS[job.now]
  if (!step) return null
  function go() {
    if (job.now === 'at_scene') {
      onFinish()
      return
    }
    const left: Update[] = [
      // The server wants both steps. For a person it is one.
      ...(job.status === 'acknowledged' ? [] : [{ kind: 'step', to: 'acknowledged' } as const]),
      { kind: 'step', to: 'en_route' },
    ]
    const updates: Update[] = job.now === 'said_yes' ? left : [{ kind: 'step', to: 'on_scene' }]
    tell(job.id, updates, { undoFor: UNDO_MS })
  }
  return (
    <Button look="go" icon={step.icon} onClick={go}>
      {step.words}
    </Button>
  )
}
