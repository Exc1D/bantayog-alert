import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Dices, RotateCcw, Shuffle } from 'lucide-react'
import { Bantay } from '@bantayog/shared-ui/bantay'
import { Button, SteadyButton } from '../components/ui'
import { isOpen, PRACTICE_JOB } from '../data/job'
import { Held, useHeld } from '../job/Held'
import { JobPage, SosPage } from '../job/JobPage'
import { cheer } from '../lib/alarm'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { Frame } from '../screens/Frame'
import page from '../screens/Page.module.css'
import { DRILL_IDS, DRILLS } from './drills'
import { endingOf, jobOf, type Practice } from './office'
import { PatchBadge } from './PatchBadge'
import { earn, patchesOf, type DrillId } from './patches'
import { usePractice } from './PracticeLayout'
import styles from './Practice.module.css'

/** One they have not done yet, or any of them. */
function surprise(last?: DrillId): DrillId {
  const done = patchesOf()
  const isNew = DRILL_IDS.filter((id) => !done[id])
  const from = (isNew.length > 0 ? isNew : DRILL_IDS).filter((id) => id !== last)
  return from[Math.floor(Math.random() * from.length)] ?? 'cat'
}

export function PracticePage() {
  const { start } = usePractice()
  const navigate = useNavigate()
  const patches = patchesOf()
  return (
    <Frame>
      <h1>{t('Practice a call')}</h1>
      <p className={page.text}>
        {t(
          'The real screens, with a made-up call. Nothing is sent. A real call always comes first.',
        )}
      </p>
      <Button
        look="go"
        icon={Dices}
        onClick={() => {
          start(surprise())
        }}
      >
        {t('Surprise me')}
      </Button>
      <ul className={page.list}>
        {DRILL_IDS.map((id) => (
          <li key={id}>
            <button
              type="button"
              className={styles.drill}
              onClick={() => {
                start(id)
              }}
            >
              <PatchBadge id={id} patch={patches[id]} />
              <span>
                <strong>{t(DRILLS[id].title)}</strong>
                <span className={page.soft}>{t(DRILLS[id].teaches)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Button icon={ArrowLeft} onClick={() => void navigate('/')}>
        {t('Go back')}
      </Button>
    </Frame>
  )
}

/** The real page of a job until it is over. */
export function PracticeJobPage() {
  const { practice } = usePractice()
  const held = useHeld()
  if (!practice) return null
  if (isOpen(jobOf(practice).now)) return <JobPage id={PRACTICE_JOB} />
  const ending = endingOf(practice)
  if (ending === null) {
    return (
      <main className={styles.end}>
        <h1>{t('One moment…')}</h1>
        <Held saved={held} jobId={PRACTICE_JOB} />
      </main>
    )
  }
  if (ending === 'won') return <Won practice={practice} />
  return <NotYet practice={practice} isForgotten={ending === 'forgot'} />
}

export const PracticeSosPage = () => <SosPage id={PRACTICE_JOB} />

/** Reading matters more than being fast, so that is what the last question is about. */
function Won({ practice: { drill, job } }: { practice: Practice }) {
  const { won, places } = DRILLS[drill]
  const [answer, setAnswer] = useState<Words | null>(null)
  const isSharp = answer !== null && t(answer) === job.landmark
  useEffect(() => {
    earn(drill, false)
    cheer()
  }, [drill])
  return (
    <main className={styles.end}>
      <div className={styles.prize}>
        <PatchBadge id={drill} patch={{ isSharp }} />
        <Bantay mood="happy" className={styles.dog ?? ''} />
      </div>
      <h1>{t(won)}</h1>
      {answer === null ? (
        <fieldset className={styles.quiz}>
          <legend>{t('One question: where was it?')}</legend>
          {places.map((place) => (
            <SteadyButton
              key={place}
              onClick={() => {
                setAnswer(place)
                if (t(place) !== job.landmark) return
                earn(drill, true)
                cheer()
              }}
            >
              {t(place)}
            </SteadyButton>
          ))}
        </fieldset>
      ) : (
        <p role="status">
          {isSharp
            ? t('Right! You get the gold ring.')
            : t('It was here: {place}. Next time, read where before you go.', {
                place: job.landmark,
              })}
        </p>
      )}
      <Next last={drill} />
    </main>
  )
}

function NotYet({ practice, isForgotten }: { practice: Practice; isForgotten: boolean }) {
  const { must } = DRILLS[practice.drill]
  return (
    <main className={styles.end}>
      <Bantay mood="lost" className={styles.dog ?? ''} />
      <h1>{isForgotten ? t('Almost!') : t('You said that you cannot go')}</h1>
      <p>
        {!isForgotten
          ? t('That is a good answer too. The office asks someone else at once.')
          : must === 'sos'
            ? t('This one was about the SOS. Hold it at the scene, before you finish.')
            : t('This one was about more help. Tap "Tell the office" before you finish.')}
      </p>
      <Next last={practice.drill} canRepeat />
    </main>
  )
}

function Next({ last, canRepeat = false }: { last: DrillId; canRepeat?: boolean }) {
  const { start } = usePractice()
  const navigate = useNavigate()
  return (
    <div className={styles.next}>
      <SteadyButton
        look="go"
        icon={canRepeat ? RotateCcw : Shuffle}
        onClick={() => {
          start(canRepeat ? last : surprise(last))
        }}
      >
        {canRepeat ? t('Try it again') : t('Another one')}
      </SteadyButton>
      <SteadyButton icon={ArrowLeft} onClick={() => void navigate('/')}>
        {t('Go to the start')}
      </SteadyButton>
    </div>
  )
}
