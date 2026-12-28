import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, BellOff, BellRing, Check, Phone, X } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink, Choices, Sheet, SteadyButton } from '../components/ui'
import { UNDO_MS, useJobs } from '../data/Jobs'
import { isWorking, PRACTICE_JOB, type JobNow } from '../data/job'
import { useNow } from '../hooks/useNow'
import { NATIONAL, useOffice } from '../hooks/useOffice'
import { ring } from '../lib/alarm'
import { t } from '../lib/language'
import { isPracticing } from '../practice/running'
import { ago, CANNOT_GO, ON_ANOTHER_JOB, timeLeft } from '../lib/words'
import { JobFacts } from './JobFacts'
import { SosButton } from './SosButton'
import { Refused } from './Updates'
import styles from './Job.module.css'

/** Gives back whether this call broke into a practice: what was made up is real now. */
function useRinging({ id }: JobNow, isRinging: boolean): boolean {
  const isPractice = id === PRACTICE_JOB
  const [endedPractice] = useState(() => !isPractice && isPracticing())
  useEffect(() => {
    if (!isRinging) return undefined
    // Others in the station must not jump up for a practice.
    return isPractice ? ring(2, 0.3) : ring()
  }, [isRinging, isPractice])
  return endedPractice
}

/** Two answers, one tap each. It rings until there is one. */
export function CallScreen({ job }: { job: JobNow }) {
  const { open, tell, know } = useJobs()
  const running = open.find((other) => isWorking(other.now))
  const navigate = useNavigate()
  const now = useNow(1_000)
  const [isQuiet, setIsQuiet] = useState(false)
  const [isAsking, setIsAsking] = useState(false)
  const endedPractice = useRinging(job, !isQuiet && !isAsking)

  return (
    <div className={styles.screen}>
      <StatusBar />
      {running && <BackTo jobId={running.id} />}
      {endedPractice && (
        <p className={styles.isReal}>{t('This one is REAL. The practice is over.')}</p>
      )}
      <CanYouGo answerBy={job.answerBy} now={now} />
      <main className={styles.body}>
        <JobFacts job={job} />
        <Sent job={job} now={now} />
        <Refused
          saved={job.refused}
          onKnow={() => {
            know(job.id)
          }}
        />
        <div className={styles.two}>
          <CallOffice townId={job.townId} />
          <Button
            icon={BellOff}
            disabled={isQuiet}
            onClick={() => {
              setIsQuiet(true)
            }}
          >
            {isQuiet ? t('Sound is off') : t('Stop the sound')}
          </Button>
        </div>
      </main>
      <div className={styles.dock}>
        <SteadyButton
          look="go"
          icon={Check}
          onClick={() => {
            tell(job.id, [{ kind: 'accept' }])
            // Whatever page the call came over, now there is only the job.
            void navigate(`/dispatches/${job.id}`)
          }}
        >
          {t("I'm going")}
        </SteadyButton>
        <div className={running && styles.two}>
          <SteadyButton
            icon={X}
            onClick={() => {
              setIsAsking(true)
            }}
          >
            {t("I can't go")}
          </SteadyButton>
          {running && <SosButton job={running} />}
        </div>
      </div>
      {isAsking && (
        <Sheet
          title={t("Why can't you go?")}
          onClose={() => {
            setIsAsking(false)
          }}
        >
          <Choices
            words={running ? [ON_ANOTHER_JOB, ...CANNOT_GO] : CANNOT_GO}
            onPick={(reason) => {
              tell(job.id, [{ kind: 'decline', reason }], { undoFor: UNDO_MS })
              setIsAsking(false)
            }}
          />
        </Sheet>
      )}
    </div>
  )
}

function Sent({ job: { answerBy, sentAt }, now }: { job: JobNow; now: number }) {
  const isLate = answerBy > 0 && now >= answerBy
  return (
    <p className={styles.soft}>
      {isLate
        ? t('You are late, and someone else may be asked. You can still answer.')
        : t('Sent {ago}', { ago: ago(sentAt, now) })}
    </p>
  )
}

function CanYouGo({ answerBy, now }: { answerBy: number; now: number }) {
  return (
    <div className={styles.banner} role="alert">
      <BellRing size={26} aria-hidden="true" />
      <span>{t('Can you go?')}</span>
      {answerBy > now && (
        <span className={styles.clock} aria-label={t('Time left to answer')}>
          {timeLeft(answerBy, now)}
        </span>
      )}
    </div>
  )
}

function BackTo({ jobId }: { jobId: string }) {
  return (
    <Link to={`/dispatches/${jobId}`} className={styles.other}>
      <ArrowLeft size={24} aria-hidden="true" />
      <span>{t('Back to my job')}</span>
    </Link>
  )
}

function CallOffice({ townId }: { townId: string }) {
  const { phone } = useOffice(townId)
  return (
    <ButtonLink look="call" icon={Phone} href={`tel:${phone}`}>
      {phone === NATIONAL.phone ? t('Call 911') : t('Call the office')}
    </ButtonLink>
  )
}
