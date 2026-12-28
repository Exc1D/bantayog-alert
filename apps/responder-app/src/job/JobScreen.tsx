import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CheckCheck,
  CloudOff,
  Flag,
  LoaderCircle,
  MapPin,
  MapPinOff,
  MessageSquare,
  Navigation,
  Phone,
  type LucideIcon,
} from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink, Choices, Notice, Sheet, SteadyButton } from '../components/ui'
import { UNDO_MS, useJobs } from '../data/Jobs'
import type { JobNow } from '../data/job'
import type { Stage } from '../data/job'
import type { Update } from '../data/outbox'
import { useNow } from '../hooks/useNow'
import { useOffice } from '../hooks/useOffice'
import { useCaller } from '../hooks/useCaller'
import { tryPlaceAgain, usePlaceSent } from '../data/place-sent'
import { directionsUrl } from '../lib/directions'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { clock, FINISHES, stageName } from '../lib/words'
import { Held, useHeld } from './Held'
import { JobFacts } from './JobFacts'
import { OtherJobs } from './OtherJobs'
import { SosButton } from './SosButton'
import { OwnWords, TellSheet } from './TellSheet'
import { Refused, slow, Waiting } from './Updates'
import styles from './Job.module.css'

/** One screen from "yes" to "done". The next step is always the green button. */
export function JobScreen({ job }: { job: JobNow }) {
  const navigate = useNavigate()
  const { tell, know, callForHelp } = useJobs()
  const now = useNow(1_000)
  const [sheet, setSheet] = useState<'tell' | 'finish' | null>(null)

  const recent = useHeld()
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
        <NoPlace />
        <JobFacts job={job} />
        <Reach key={job.id} job={job} />
        <Waiting saved={job.waiting} now={now} />
        <Told job={job} />
      </main>
      <div className={styles.dock}>
        {recent.length > 0 ? (
          <Held saved={recent} jobId={job.id} />
        ) : (
          <NextStep
            key={job.now}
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
            {t('Tell the office')}
          </Button>
          <SosButton
            onSos={() => {
              callForHelp(job)
              void navigate(`/dispatches/${job.id}/sos`)
            }}
          />
        </div>
      </div>
      {sheet === 'tell' && <TellSheet onTell={say} onClose={close} />}
      {sheet === 'finish' && (
        <Sheet title={t('How did it end?')} onClose={close}>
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
      <p className={styles.soft}>{t('The caller is told this too.')}</p>
      <Choices words={FINISHES} onPick={onPick} />
      <OwnWords onDone={onPick} />
    </>
  )
}

const knownSince = (at: number) =>
  at ? t('Office knows, {time}', { time: clock(at) }) : t('Office knows')

/** Where I stand, and whether the office knows it. */
function StageLine({ job, now: time }: { job: JobNow; now: number }) {
  const { now, stage, changedAt } = job
  const isKnown = now === stage
  const [Icon, words] = isKnown
    ? [CheckCheck, knownSince(changedAt)]
    : slow(job.waiting, time).length > 0
      ? [CloudOff, t('The office does not know yet')]
      : [LoaderCircle, t('Sending…')]
  return (
    <p className={`${styles.stage ?? ''} ${isKnown ? (styles.known ?? '') : ''}`} role="status">
      <Icon size={20} strokeWidth={2.6} aria-hidden="true" />
      <span>
        {stageName(now)}. {words}
      </span>
    </p>
  )
}

/** Reads back what the office got, so nobody has to wonder. */
function Told({ job: { says, backupAt, backupWhat = 'more help' } }: { job: JobNow }) {
  if (!says && backupAt === undefined) return null
  return (
    <Notice tone="good" icon={CheckCheck} role="status">
      {t('The office has this from you:')}
      <ul className={styles.said}>
        {backupAt !== undefined && (
          <li>
            {t('You need: {what} ({time})', {
              ...{ what: translated(backupWhat), time: clock(backupAt) },
            })}
          </li>
        )}
        {says && (
          <li>
            {translated(says.text)} ({clock(says.at)})
          </li>
        )}
      </ul>
    </Notice>
  )
}

function NoPlace() {
  const { isRefused } = usePlaceSent()
  if (!isRefused) return null
  return (
    <Notice tone="warn" icon={MapPinOff} role="status">
      {t('The office cannot see where you are. Allow location for this app.')}
      <Button onClick={tryPlaceAgain}>{t('I allowed it')}</Button>
    </Notice>
  )
}

/** One word each: with the icon it says enough, and the address keeps its place. */
function Reach({ job }: { job: JobNow }) {
  const office = useOffice(job.townId)
  const { phone: caller } = useCaller(job.id)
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
          aria-label={t('Route to the place')}
        >
          {t('Route')}
        </ButtonLink>
      )}
      {caller && (
        <ButtonLink
          look="call"
          icon={Phone}
          className={styles.tile}
          href={`tel:${caller}`}
          aria-label={t('Call the caller')}
        >
          {t('Caller')}
        </ButtonLink>
      )}
      <ButtonLink
        look="call"
        icon={Phone}
        className={styles.tile}
        href={`tel:${office.phone}`}
        aria-label={office.phone === '911' ? t('Call 911') : t('Call the office')}
      >
        {office.phone === '911' ? '911' : t('Office')}
      </ButtonLink>
    </div>
  )
}

const STEPS: Partial<Record<Stage, { icon: LucideIcon; words: Words }>> = {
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
    <SteadyButton look="go" icon={step.icon} onClick={go}>
      {t(step.words)}
    </SteadyButton>
  )
}
