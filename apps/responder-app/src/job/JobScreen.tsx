import { useEffect, useState } from 'react'
import {
  Camera,
  CheckCheck,
  CloudOff,
  Flag,
  LoaderCircle,
  MapPin,
  MapPinOff,
  MessageSquare,
  Moon,
  Navigation,
  Phone,
  type LucideIcon,
} from 'lucide-react'
import { canShow, needsScreen, useCamera } from '../camera/Camera'
import { CameraWasLow } from '../camera/CameraScreens'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink, Choices, Notice, Sheet, SteadyButton } from '../components/ui'
import { UNDO_MS, useJobs } from '../data/Jobs'
import { PRACTICE_JOB, type JobNow, type Stage } from '../data/job'
import type { Saved, Update } from '../data/outbox'
import type { Line } from '../data/useOpenJobs'
import { useNow } from '../hooks/useNow'
import { useOffice } from '../hooks/useOffice'
import { useCaller } from '../hooks/useCaller'
import { tryPlaceAgain, usePlaceSent } from '../data/place-sent'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import {
  A_PHOTO,
  AT_NEW_PLACE,
  clock,
  FINISHES,
  stageName,
  TO_NEW_PLACE,
  updateText,
} from '../lib/words'
import { Road } from '../station/Road'
import { Held, useHeld } from './Held'
import { isToNewPlace, settleNewPlace } from './new-place'
import { HelpLine, helpState } from './HelpLine'
import { JobFacts } from './JobFacts'
import { OtherJobs } from './OtherJobs'
import { RouteLink } from './RouteLink'
import { SAFE } from './sos'
import { SosButton } from './SosButton'
import { OwnWords, TellSheet } from './TellSheet'
import { PhotosLeft } from './PhotosLeft'
import { Refused, slow, Waiting } from './Updates'
import styles from './Job.module.css'

/** One screen from "yes" to "done". The next step is always the green button. */
export function JobScreen({ job }: { job: JobNow }) {
  const { tell, know } = useJobs()
  const now = useNow(1_000)
  const [sheet, setSheet] = useState<'tell' | 'finish' | null>(null)

  const recent = useHeld()
  useEffect(() => {
    settleNewPlace(job, now)
  }, [job, now])
  const isMoving = isToNewPlace(job)
  const say = (update: Update) => {
    tell(job.id, [update], { undoFor: UNDO_MS })
  }
  const close = () => {
    setSheet(null)
  }
  return (
    <div className={styles.screen}>
      <StatusBar menu={job.id !== PRACTICE_JOB} />
      <OtherJobs job={job} />
      <main className={styles.body}>
        <StageLine job={job} now={now} />
        {!helpState(job) && <Road at={isMoving ? 'on_the_way' : job.now} />}
        <Refused
          saved={job.refused}
          onKnow={() => {
            know(job.id)
          }}
        />
        <HelpLine job={job} />
        <NoPlace />
        <CameraWasLow />
        <JobFacts job={job} canRead />
        <Reach key={job.id} job={job} />
        <Waiting saved={job.waiting} now={now} />
        <PhotosLeft now={now} />
        <Told job={job} />
      </main>
      <div className={styles.dock}>
        {recent.length > 0 ? (
          <Held saved={recent} jobId={job.id} />
        ) : (
          <NextStep
            key={`${job.now}:${String(isMoving)}`}
            job={job}
            isMoving={isMoving}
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
          <SosButton job={job} />
        </div>
      </div>
      {sheet === 'tell' && <TellSheet jobId={job.id} onTell={say} onClose={close} />}
      {sheet === 'finish' && (
        <Sheet title={t('How did it end?')} onClose={close}>
          <FinishChoices
            jobId={job.id}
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

interface FinishChoicesProps {
  jobId: string
  onPick: (summary: string) => void
}

function FinishChoices({ jobId, onPick }: FinishChoicesProps) {
  return (
    <>
      <p className={styles.soft}>{t('The caller is told this too.')}</p>
      <Choices words={FINISHES} onPick={onPick} />
      <OwnWords about={`${jobId}:finish`} onDone={onPick} />
    </>
  )
}

const MESSAGES: readonly Update['kind'][] = ['say', 'backup', 'photo']
const isMessage = ({ update }: Saved) => MESSAGES.includes(update.kind)

/** With an answer to it, the call for help has its own line on top. */
const openAsk = (job: JobNow) => (helpState(job) ? undefined : job.backupAt)

/** The newest thing they asked or told, once the office has it. */
function newestTold(job: JobNow) {
  const { says, backupWhat = 'more help', photoAt = 0 } = job
  const asked: Update = { kind: 'backup', reason: backupWhat }
  const told = [
    { what: updateText(asked), at: openAsk(job) ?? 0 },
    { what: t(A_PHOTO), at: photoAt },
    ...(says && says.text !== SAFE ? [{ what: translated(says.text), at: says.at }] : []),
  ]
  return told.reduce((newest, one) => (one.at > newest.at ? one : newest))
}

/** "Ambulance: NOT sent yet" matters more than "On the way. Office knows". */
function stageLine(job: JobNow, time: number, line: Line): [LucideIcon, string] {
  const messages = job.waiting.filter((one) => isMessage(one) && one.heldUntil <= time)
  // A call for help that is not out yet comes before anything else.
  const unsent = messages.find(({ update }) => update.kind === 'backup') ?? messages.at(-1)
  if (unsent) {
    const what = updateText(unsent.update)
    return slow([unsent], time, line).length > 0
      ? [CloudOff, t('{what}: NOT sent yet', { what })]
      : [LoaderCircle, `${what}: ${t('Sending…')}`]
  }
  const stage = stageName(job.now)
  if (job.now !== job.stage) {
    return slow(job.waiting, time, line).length > 0
      ? [CloudOff, `${stage}. ${t('The office does not know yet')}`]
      : [LoaderCircle, `${stage}. ${t('Sending…')}`]
  }
  const { what, at } = newestTold(job)
  return [CheckCheck, `${at > job.changedAt ? what : stage}. ${t('Office knows')}`]
}

/** The newest thing I said or did, and whether the office knows it. */
function StageLine({ job, now }: { job: JobNow; now: number }) {
  const { line } = useJobs()
  const [Icon, words] = stageLine(job, now, line)
  const isKnown = Icon === CheckCheck
  return (
    <p className={`${styles.stage ?? ''} ${isKnown ? (styles.known ?? '') : ''}`} role="status">
      <Icon size={20} strokeWidth={2.6} aria-hidden="true" />
      <span>{words}</span>
    </p>
  )
}

/** An SOS that is over, and what the first line says already, only take up room. */
const isWorthRepeating = ({ says, sosAt }: JobNow) =>
  says?.text !== AT_NEW_PLACE &&
  says?.text !== TO_NEW_PLACE &&
  (says?.text !== SAFE || sosAt !== undefined)

function toldLines(job: JobNow): { words: string; at: number }[] {
  const { backupWhat = 'more help', photoAt, says } = job
  const backupAt = openAsk(job)
  return [
    backupAt !== undefined && {
      words: t('You need: {what}', { what: translated(backupWhat) }),
      at: backupAt,
    },
    says && isWorthRepeating(job) && { words: translated(says.text), at: says.at },
    photoAt !== undefined && { words: t(A_PHOTO), at: photoAt },
  ].filter((line) => typeof line === 'object')
}

/** Reads back what the office got, so nobody has to wonder. */
function Told({ job }: { job: JobNow }) {
  const lines = toldLines(job)
  if (lines.length === 0) return null
  return (
    <Notice tone="good" icon={CheckCheck} role="status">
      {t('The office has this from you:')}
      <ul className={styles.said}>
        {lines.map(({ words, at }) => (
          <li key={words}>
            {words} ({clock(at)})
          </li>
        ))}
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
  return (
    <div className={styles.tiles}>
      <RouteLink job={job} name="Route to the place" words="Route" className={styles.tile} />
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
      {job.id !== PRACTICE_JOB && canShow() && <CameraTile job={job} />}
    </div>
  )
}

/** One tap, and after that the phone needs no hands any more. */
function CameraTile({ job }: { job: JobNow }) {
  const { aim, setIsDark, turn } = useCamera()
  const isNeeded = needsScreen(useJobs())
  if (isNeeded && job.isCameraOn) return null
  return job.isCameraOn ? (
    <SteadyButton
      icon={Moon}
      className={styles.tile}
      aria-label={t('Make the screen dark. The camera stays on')}
      onClick={() => {
        setIsDark(true)
      }}
    >
      {t('Dark screen')}
    </SteadyButton>
  ) : (
    <SteadyButton
      icon={Camera}
      className={styles.tile}
      aria-label={t('Turn on the camera: the office sees and hears what you do')}
      onClick={() => {
        // An SOS keeps the screen: then it goes on at once, without a look at it first.
        if (isNeeded) turn(job.id)
        else aim(job.id)
      }}
    >
      {t('Camera')}
    </SteadyButton>
  )
}

const STEPS: Partial<Record<Stage, { icon: LucideIcon; words: Words }>> = {
  said_yes: { icon: Navigation, words: "I'm on my way" },
  on_the_way: { icon: MapPin, words: "I'm here" },
  at_scene: { icon: Flag, words: "I'm done here" },
}

interface NextStepProps {
  job: JobNow
  /** On the way again, because the place moved. */
  isMoving: boolean
  onFinish: () => void
}

function NextStep({ job, isMoving, onFinish }: NextStepProps) {
  const { tell } = useJobs()
  const step = STEPS[isMoving ? 'on_the_way' : job.now]
  if (!step) return null
  function go() {
    if (isMoving) {
      tell(job.id, [{ kind: 'say', text: AT_NEW_PLACE }], { undoFor: UNDO_MS })
      return
    }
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
