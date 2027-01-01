import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { LoaderCircle, Phone } from 'lucide-react'
import { StatusBar } from '../components/StatusBar'
import { Button, ButtonLink } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { t, translated } from '../lib/language'
import { useOffice } from '../hooks/useOffice'
import { isWorking } from '../data/job'
import { CallScreen } from './CallScreen'
import { JobScreen } from './JobScreen'
import { SosScreen } from './SosScreen'
import { sosState } from './sos'
import styles from './Job.module.css'

export function JobPage({ id }: { id?: string }) {
  const params = useParams()
  const dispatchId = id ?? params.dispatchId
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
          {isLost ? t('No signal for this job yet') : t('Getting the job…')}
        </h1>
        <p className={styles.near}>
          {isLost
            ? t('It opens by itself when the signal is back. Can you make a call? Ask where to go.')
            : t('This takes a moment.')}
        </p>
        <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
          {t('Call {office}', { office: translated(office.name) })}
        </ButtonLink>
        <Button look="quiet" onClick={() => void navigate('/')}>
          {t('Go to the start')}
        </Button>
      </main>
    </div>
  )
}

export function SosPage({ id }: { id?: string }) {
  const params = useParams()
  const dispatchId = id ?? params.dispatchId
  const job = useJobs().sos.find(({ id }) => id === dispatchId)
  const state = job ? sosState(job) : 'none'
  return job && state !== 'none' ? (
    <SosScreen job={job} state={state} />
  ) : (
    <Navigate to={`/dispatches/${dispatchId ?? ''}`} replace />
  )
}
