import { useEffect } from 'react'
import { ChevronRight, Eye, Phone, ShieldAlert } from 'lucide-react'
import { PhotoButton } from '../components/PhotoButton'
import { StatusBar } from '../components/StatusBar'
import { ButtonLink, Notice, SteadyButton } from '../components/ui'
import type { AskNow } from '../data/ask'
import { UNDO_MS, useJobs } from '../data/Jobs'
import { NO_JOB } from '../data/outbox'
import { keepPhoto } from '../data/photos'
import { useNow } from '../hooks/useNow'
import { useOffice } from '../hooks/useOffice'
import { keepBeeping } from '../lib/alarm'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { A_PHOTO, ago, askText, CANT_TELL, HOW_MANY, typeName } from '../lib/words'
import { PlaceOf } from './JobFacts'
import { OwnWords } from './TellSheet'
import styles from './Job.module.css'

/** Enough to be noticed. It is not a call, and must not sound like one. */
const BEEPS = 1

interface Props {
  ask: AskNow
  onClose: () => void
}

/**
 * Somebody who is free may stand right next to it. One question, read in a second, and
 * the answer is one tap: big, and all of them the same, so that no color says what to
 * answer. They opened it themselves: it never comes over what they are doing.
 */
export function AskScreen({ ask, onClose }: Props) {
  const { uid, tell } = useJobs()
  const now = useNow(1_000)
  const { about, id: askId, words } = ask
  const say = (text: string, photoUploadId?: string) => {
    const answer = { askId, words, text, ...(photoUploadId && { photoUploadId }) }
    tell(NO_JOB, [{ kind: 'answer', ...answer }], { undoFor: UNDO_MS })
    onClose()
  }
  return (
    <div className={styles.screen}>
      <StatusBar />
      <div className={`${styles.banner ?? ''} ${styles.asks ?? ''}`}>
        <Eye size={28} aria-hidden="true" />
        <span>{t('The office asks you')}</span>
        <SteadyButton className={styles.later} onClick={onClose}>
          {t('Later')}
        </SteadyButton>
      </div>
      <main className={styles.body}>
        <h1 className={styles.question}>{askText(words)}</h1>
        <Notice tone="warn" icon={ShieldAlert}>
          <strong>{t('You are NOT being sent.')}</strong> {t('Look only from where you are safe.')}
        </Notice>
        <div>
          <p className={styles.strong}>{typeName(about.type)}</p>
          <PlaceOf incident={about} />
        </div>
        <p className={styles.soft}>{t('Asked {ago}', { ago: ago(ask.at, now) })}</p>
        <OwnWords about={`ask:${askId}`} onDone={say} />
        <CallOffice />
      </main>
      <div className={styles.dock}>
        <Answers
          ask={ask}
          onSay={say}
          onPhoto={(file) => {
            say(A_PHOTO, keepPhoto(uid, file))
          }}
        />
      </div>
    </div>
  )
}

function CallOffice() {
  const office = useOffice(undefined)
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
}

function Answers({ ask, onSay, onPhoto }: AnswersProps) {
  const button = (words: Words) => (
    <SteadyButton
      key={words}
      onClick={() => {
        onSay(words)
      }}
    >
      {t(words)}
    </SteadyButton>
  )
  if (ask.kind === 'photo') {
    return (
      <>
        <PhotoButton look="go" isNow onPhoto={onPhoto}>
          {t('Take the photo')}
        </PhotoButton>
        {button("I can't now")}
      </>
    )
  }
  const answers: readonly Words[] = ask.kind === 'how_many' ? HOW_MANY : ['Yes', 'No']
  return (
    <>
      <div className={styles.answers}>{answers.map(button)}</div>
      {button(CANT_TELL)}
    </>
  )
}

/** On every page, until they have answered. */
export function AskBar({ ask, onOpen }: { ask: AskNow; onOpen: () => void }) {
  useEffect(() => keepBeeping(BEEPS), [])
  return (
    <button
      type="button"
      className={`${styles.other ?? ''} ${styles.strip ?? ''} ${styles.ringing ?? ''}`}
      onClick={onOpen}
      // Without it the button has no name: a screen reader skips an alert there.
      aria-label={`${t('The office asks you')} ${askText(ask.words)}`}
    >
      <Eye size={24} aria-hidden="true" />
      <span role="alert">
        <strong className={styles.first}>{t('The office asks you')}</strong>
        {askText(ask.words)}
      </span>
      <ChevronRight size={24} aria-hidden="true" />
    </button>
  )
}
