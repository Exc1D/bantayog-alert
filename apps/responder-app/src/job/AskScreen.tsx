import { useEffect, type ReactNode } from 'react'
import { Check, ChevronRight, ClipboardList, Eye, Phone, type LucideIcon } from 'lucide-react'
import { ON_IT } from '@bantayog/shared-validators'
import { PhotoButton } from '../components/PhotoButton'
import { StatusBar } from '../components/StatusBar'
import { ButtonLink, SteadyButton } from '../components/ui'
import type { AskNow } from '../data/ask'
import { UNDO_MS, useJobs, type Asked } from '../data/Jobs'
import { NO_JOB } from '../data/outbox'
import { keepPhoto } from '../data/photos'
import { useNow } from '../hooks/useNow'
import { useOffice } from '../hooks/useOffice'
import { keepBeeping } from '../lib/alarm'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { A_PHOTO, ago, askText, CANT_TELL, HOW_MANY, placeName, typeName } from '../lib/words'
import { PlaceOf } from './JobFacts'
import { RouteLink } from './RouteLink'
import { SosButton } from './SosButton'
import { OwnWords } from './TellSheet'
import styles from './Job.module.css'

const isTask = ({ kind }: AskNow) => kind === 'task'

/** A minute of it. After that the bar on top stays, and the office can call. */
const BEEPS = 4

interface Props {
  asked: Asked
  /** It becomes a bar on top. */
  onLater: () => void
  /** They said it. When they take it back, the question is there again. */
  onSaid: () => void
}

/**
 * The office cannot see what they see. One question, read in a second, and the answer
 * is one tap: big, and all of them the same, so that no color says what to answer.
 */
export function AskScreen({ asked: { ask, job }, onLater, onSaid }: Props) {
  const { uid, tell } = useJobs()
  const now = useNow(1_000)
  useEffect(() => (ask.said === undefined ? keepBeeping(BEEPS) : undefined), [ask.said])
  const say = (text: string, photoUploadId?: string) => {
    const { id: askId, words } = ask
    const answer = { askId, words, text, ...(photoUploadId && { photoUploadId }) }
    tell(job?.id ?? NO_JOB, [{ kind: 'answer', ...answer }], { undoFor: UNDO_MS })
    onSaid()
  }
  const Icon = isTask(ask) ? ClipboardList : Eye
  return (
    <div className={styles.screen}>
      <StatusBar />
      <div className={`${styles.banner ?? ''} ${styles.asks ?? ''}`}>
        <Icon size={28} aria-hidden="true" />
        <span role="alert">
          {isTask(ask) ? t('The office asks you to do this') : t('The office asks you')}
        </span>
        <SteadyButton className={styles.later} onClick={onLater}>
          {t('Later')}
        </SteadyButton>
      </div>
      <main className={styles.body}>
        <h1 className={styles.question}>{askText(ask.words)}</h1>
        <About asked={{ ask, ...(job && { job }) }} />
        <p className={styles.soft}>{t('Asked {ago}', { ago: ago(ask.at, now) })}</p>
        <OwnWords about={`ask:${ask.id}`} onDone={say} />
        <CallOffice townId={job?.townId} />
      </main>
      <div className={styles.dock}>
        <Answers
          ask={ask}
          onSay={say}
          onPhoto={(file) => {
            say(A_PHOTO, keepPhoto(uid, file))
          }}
        >
          {job && <SosButton job={job} />}
        </Answers>
      </div>
    </div>
  )
}

/** Somebody who was not sent there has to know where to look, and how to get there. */
function About({ asked: { ask, job } }: { asked: Asked }) {
  const { about } = ask
  if (job) {
    return (
      <p className={styles.near}>
        {typeName(job.type)}, {placeName(job)}
      </p>
    )
  }
  if (!about) return null
  return (
    <>
      <div>
        <p className={styles.strong}>{typeName(about.type)}</p>
        <PlaceOf incident={about} />
      </div>
      <RouteLink job={about} name="Route to the place" words="Route" />
    </>
  )
}

function CallOffice({ townId }: { townId: string | undefined }) {
  const office = useOffice(townId)
  return (
    <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
      {t('Call {office}', { office: translated(office.name) })}
    </ButtonLink>
  )
}

interface AnswersProps {
  ask: AskNow
  onSay: (text: string) => void
  onPhoto: (file: File) => void
  /** The SOS, at the right as on the job: on a small phone a row of its own was out of sight. */
  children: ReactNode
}

function Answers({ ask, onSay, onPhoto, children }: AnswersProps) {
  const button = (words: Words, icon?: LucideIcon) => (
    <SteadyButton
      key={words}
      {...(icon && { icon, look: 'go' })}
      onClick={() => {
        onSay(words)
      }}
    >
      {t(words)}
    </SteadyButton>
  )
  const [first, cannot] = {
    yes_no: [
      <div key="yes_no" className={styles.answers}>
        {(['Yes', 'No'] as const).map((words) => button(words))}
      </div>,
      CANT_TELL,
    ] as const,
    how_many: [
      <div key="how_many" className={styles.answers}>
        {HOW_MANY.map((words) => button(words))}
      </div>,
      CANT_TELL,
    ] as const,
    photo: [
      <PhotoButton key="photo" look="go" isNow onPhoto={onPhoto}>
        {t('Take the photo')}
      </PhotoButton>,
      "I can't now",
    ] as const,
    task: [button(ask.said === undefined ? ON_IT : 'Done', Check), "I can't do it"] as const,
  }[ask.kind]
  return (
    <>
      {first}
      <div className={children ? styles.two : styles.stack}>
        {button(cannot)}
        {children}
      </div>
    </>
  )
}

/** What they put aside, or are doing. On every page, until the office has the last word on it. */
export function AskBar({ asked: { ask }, onOpen }: { asked: Asked; onOpen: () => void }) {
  const isDoing = ask.said !== undefined
  const Icon = isTask(ask) ? ClipboardList : Eye
  return (
    <button
      type="button"
      className={`${styles.other ?? ''} ${styles.strip ?? ''} ${isDoing ? '' : (styles.ringing ?? '')}`}
      onClick={onOpen}
    >
      <Icon size={24} aria-hidden="true" />
      <span>
        <strong className={styles.first}>
          {isDoing ? t('Done with this?') : t('The office waits for your answer')}
        </strong>
        {askText(ask.words)}
      </span>
      <ChevronRight size={24} aria-hidden="true" />
    </button>
  )
}
