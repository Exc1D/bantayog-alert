import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BellOff, BellRing, Check, Phone, X } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink, Choices, Sheet, SteadyButton } from '../components/ui'
import { UNDO_MS, useJobs } from '../data/Jobs'
import { isWorking, type JobNow } from '../data/job'
import { useNow } from '../hooks/useNow'
import { NATIONAL, useOffice } from '../hooks/useOffice'
import { ring } from '../lib/alarm'
import { t } from '../lib/language'
import { ago, CANNOT_GO, ON_ANOTHER_JOB, timeLeft } from '../lib/words'
import { JobFacts } from './JobFacts'
import { Refused } from './Updates'
import styles from './Job.module.css'

/** Two answers, one tap each. It rings until there is one. */
export function CallScreen({ job }: { job: JobNow }) {
  const { open, tell, know } = useJobs()
  const isBusy = open.some((other) => isWorking(other.now))
  const navigate = useNavigate()
  const office = useOffice(job.townId)
  const now = useNow(1_000)
  const [isQuiet, setIsQuiet] = useState(false)
  const [isAsking, setIsAsking] = useState(false)

  // It rings on when they go back without an answer.
  const isRinging = !isQuiet && !isAsking
  useEffect(() => (isRinging ? ring() : undefined), [isRinging])

  const isLate = job.answerBy > 0 && now >= job.answerBy
  return (
    <div className={styles.screen}>
      <StatusBar />
      <div className={styles.banner} role="alert">
        <BellRing size={26} aria-hidden="true" />
        <span>{t('Can you go?')}</span>
        {job.answerBy > 0 && !isLate && (
          <span className={styles.clock} aria-label={t('Time left to answer')}>
            {timeLeft(job.answerBy, now)}
          </span>
        )}
      </div>
      <main className={styles.body}>
        <JobFacts job={job} />
        <p className={styles.soft}>
          {isLate
            ? t('You are late, and someone else may be asked. You can still answer.')
            : t('Sent {ago}', { ago: ago(job.sentAt, now) })}
        </p>
        <Refused
          saved={job.refused}
          onKnow={() => {
            know(job.id)
          }}
        />
        <div className={styles.two}>
          <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
            {office.phone === NATIONAL.phone ? t('Call 911') : t('Call the office')}
          </ButtonLink>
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
        <SteadyButton
          icon={X}
          onClick={() => {
            setIsAsking(true)
          }}
        >
          {t("I can't go")}
        </SteadyButton>
      </div>
      {isAsking && (
        <Sheet
          title={t("Why can't you go?")}
          onClose={() => {
            setIsAsking(false)
          }}
        >
          <Choices
            words={isBusy ? [ON_ANOTHER_JOB, ...CANNOT_GO] : CANNOT_GO}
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
