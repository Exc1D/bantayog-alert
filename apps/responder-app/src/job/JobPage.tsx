import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { LoaderCircle, Phone } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { useOffice } from '../hooks/useOffice'
import { isWorking } from '../data/job'
import { CallScreen } from './CallScreen'
import { JobScreen } from './JobScreen'
import { SosScreen } from './SosScreen'
import styles from './Job.module.css'

export function JobPage() {
  const { dispatchId } = useParams()
  const { open, line } = useJobs()
  const job = open.find(({ id }) => id === dispatchId)
  if (job?.now === 'asked') return <CallScreen key={job.id} job={job} />
  if (job && isWorking(job.now)) return <JobScreen key={job.id} job={job} />
  // It is over, or was never theirs. How it ended is told on its own screen.
  if (job || line === 'live') return <Navigate to="/" replace />
  return <NotHereYet isLost={line === 'lost'} />
}

/** An alert was tapped, and the job itself has not reached this phone. */
function NotHereYet({ isLost }: { isLost: boolean }) {
  const navigate = useNavigate()
  const office = useOffice(undefined)
  return (
    <div className={styles.screen}>
      <StatusBar />
      <main className={styles.body}>
        <LoaderCircle size={48} aria-hidden="true" />
        <h1 className={styles.what}>
          {isLost ? 'No signal for this job yet' : 'Getting the job…'}
        </h1>
        <p className={styles.near}>
          {isLost
            ? 'It opens by itself when the signal is back. Can you make a call? Ask where to go.'
            : 'This takes a moment.'}
        </p>
        <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
          Call {office.name}
        </ButtonLink>
        <Button look="quiet" onClick={() => void navigate('/')}>
          Go to the start
        </Button>
      </main>
    </div>
  )
}

export function SosPage() {
  const { dispatchId } = useParams()
  const job = useJobs().open.find(({ id }) => id === dispatchId)
  return job ? <SosScreen job={job} /> : <Navigate to="/" replace />
}
