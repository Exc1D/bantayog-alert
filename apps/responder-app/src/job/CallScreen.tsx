import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BellOff, BellRing, Check, Phone, X } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink, Choices, Sheet } from '../components/ui'
import { UNDO_MS, useJobs, type JobNow } from '../data/Jobs'
import { useNow } from '../hooks/useNow'
import { useOffice } from '../hooks/useOffice'
import { ring } from '../lib/alarm'
import { ago, CANNOT_GO, timeLeft } from '../lib/words'
import { JobFacts } from './JobFacts'
import { Refused } from './Updates'
import styles from './Job.module.css'

/** Two answers, one tap each. It rings until there is one. */
export function CallScreen({ job }: { job: JobNow }) {
  const { tell, know } = useJobs()
  const navigate = useNavigate()
  const office = useOffice(job.townId)
  const now = useNow(1_000)
  const [isQuiet, setIsQuiet] = useState(false)
  const [isAsking, setIsAsking] = useState(false)

  useEffect(() => (isQuiet ? undefined : ring()), [isQuiet])

  const isLate = job.answerBy > 0 && now >= job.answerBy
  return (
    <div className={styles.screen}>
      <StatusBar />
      <div className={styles.banner} role="alert">
        <BellRing size={26} aria-hidden="true" />
        <span>Can you go?</span>
        {job.answerBy > 0 && !isLate && (
          <span className={styles.clock} aria-label="Time left to answer">
            {timeLeft(job.answerBy, now)}
          </span>
        )}
      </div>
      <main className={styles.body}>
        <JobFacts job={job} />
        <p className={styles.soft}>
          {isLate
            ? 'You are late, and someone else may be asked. You can still answer.'
            : `Sent ${ago(job.sentAt, now)}`}
        </p>
        <Refused
          saved={job.refused}
          onKnow={() => {
            know(job.id)
          }}
        />
        <div className={styles.two}>
          <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
            Call {office.name}
          </ButtonLink>
          <Button
            icon={BellOff}
            disabled={isQuiet}
            onClick={() => {
              setIsQuiet(true)
            }}
          >
            {isQuiet ? 'Sound is off' : 'Stop the sound'}
          </Button>
        </div>
      </main>
      <div className={styles.dock}>
        <Button
          look="go"
          icon={Check}
          onClick={() => {
            tell(job.id, [{ kind: 'accept' }])
            // Whatever page the call came over, now there is only the job.
            void navigate(`/dispatches/${job.id}`)
          }}
        >
          I&apos;m going
        </Button>
        <Button
          icon={X}
          onClick={() => {
            setIsQuiet(true)
            setIsAsking(true)
          }}
        >
          I can&apos;t go
        </Button>
      </div>
      {isAsking && (
        <Sheet
          title="Why can't you go?"
          onClose={() => {
            setIsAsking(false)
          }}
        >
          <Choices
            words={CANNOT_GO}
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
