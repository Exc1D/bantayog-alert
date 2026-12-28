import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ban, Eye, MessageCircleWarning, Send, UsersRound, type LucideIcon } from 'lucide-react'
import { PhotoButton } from '../components/PhotoButton'
import { Button, Choices, Sheet, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { PRACTICE_JOB } from '../data/job'
import type { Update } from '../data/outbox'
import { keepPhoto } from '../data/photos'
import { forgetWords, readWords, saveWords } from '../lib/draft'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { CANNOT_GO_ON, MORE_HELP, TO_SAY } from '../lib/words'
import styles from './Job.module.css'

type Topic = 'help' | 'different' | 'stop'

const TOPICS: Record<
  Topic,
  {
    icon: LucideIcon
    name: Words
    title: Words
    words: readonly string[]
    toUpdate: (w: string) => Update
  }
> = {
  help: {
    ...{ icon: UsersRound, name: 'We need more help', title: 'What do you need?' },
    words: MORE_HELP,
    toUpdate: (reason) => ({ kind: 'backup', reason }),
  },
  different: {
    ...{ icon: MessageCircleWarning, name: 'Something is different here', title: 'What is it?' },
    words: TO_SAY,
    toUpdate: (text) => ({ kind: 'say', text }),
  },
  stop: {
    ...{ icon: Ban, name: "I can't go on", title: 'Why? The office will send someone else.' },
    words: CANNOT_GO_ON,
    toUpdate: (reason) => ({ kind: 'stop', reason }),
  },
}

interface Props {
  jobId: string
  onTell: (update: Update) => void
  onClose: () => void
}

export function TellSheet({ jobId, onTell, onClose }: Props) {
  const navigate = useNavigate()
  const { uid } = useJobs()
  const [topic, setTopic] = useState<Topic | null>(null)
  if (topic) {
    const { title, words, toUpdate } = TOPICS[topic]
    const pick = (word: string) => {
      onTell(toUpdate(word))
      onClose()
    }
    return (
      <Sheet key={topic} title={t(title)} onClose={onClose}>
        <Choices words={words} onPick={pick} />
        <OwnWords about={`${jobId}:${topic}`} onDone={pick} />
      </Sheet>
    )
  }
  return (
    <Sheet title={t('Tell the office')} onClose={onClose}>
      {Object.entries(TOPICS).map(([key, { icon, name }]) => (
        <SteadyButton
          key={key}
          start
          icon={icon}
          onClick={() => {
            setTopic(key as Topic)
          }}
        >
          {t(name)}
        </SteadyButton>
      ))}
      {/* These are real, also in the middle of a practice. */}
      {jobId !== PRACTICE_JOB && (
        <PhotoButton
          start
          isNow
          onPhoto={(file) => {
            onTell({ kind: 'photo', photoUploadId: keepPhoto(uid, file) })
            onClose()
          }}
        >
          {t('Show them a photo')}
        </PhotoButton>
      )}
      {jobId !== PRACTICE_JOB && (
        <SteadyButton start icon={Eye} onClick={() => void navigate('/report')}>
          {t('I see another emergency')}
        </SteadyButton>
      )}
    </Sheet>
  )
}

const focus = (field: HTMLTextAreaElement | null) => field?.focus()

interface OwnWordsProps {
  /** What the words are for, so that they are there again after an interruption. */
  about: string
  onDone: (text: string) => void
}

/** For what no button says. The keyboard comes only when it is asked for. */
export function OwnWords({ about, onDone }: OwnWordsProps) {
  const [text, setText] = useState(() => readWords(about))
  if (text === null) {
    return (
      <SteadyButton
        start
        onClick={() => {
          setText('')
        }}
      >
        {t('Something else…')}
      </SteadyButton>
    )
  }
  return (
    <form
      className={styles.stack}
      onSubmit={(event) => {
        event.preventDefault()
        if (!text.trim()) return
        forgetWords()
        onDone(text.trim())
      }}
    >
      <textarea
        ref={focus}
        aria-label={t('Your own words')}
        className={styles.write}
        maxLength={500}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          saveWords(about, event.target.value)
        }}
      />
      <Button type="submit" look="go" icon={Send} disabled={!text.trim()}>
        {t('Send')}
      </Button>
    </form>
  )
}
