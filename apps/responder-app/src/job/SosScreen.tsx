import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Phone } from 'lucide-react'
import { Button, ButtonLink } from '../components/ui'
import type { JobNow } from '../data/Jobs'
import { NATIONAL, useOffice } from '../hooks/useOffice'
import { clock } from '../lib/words'
import { closeSos, sosState } from './sos'
import styles from './Job.module.css'

const WORDS = {
  sending: {
    title: 'NOT SENT YET. Trying…',
    text: 'Call now if you can. If not, move to where there is signal. This phone keeps trying.',
  },
  open: {
    title: 'The office has your SOS',
    text: 'Get to a safe place first. Then call them, or wait for their call.',
  },
  answered: { title: 'The office answered your SOS', text: 'If you cannot reach them, call 911.' },
}

/** Never says "help is coming": this phone cannot know that. */
export function SosScreen({ job }: { job: JobNow }) {
  const navigate = useNavigate()
  const office = useOffice(job.townId)
  const state = sosState(job)
  const { title, text } = WORDS[state === 'none' ? 'answered' : state]
  const at = state === 'open' ? job.sosAt : job.sosAnsweredAt
  return (
    <main className={styles.sos}>
      <h1 role="alert">{title}</h1>
      {state !== 'sending' && at !== undefined && at > 0 && <p>{clock(at)}</p>}
      <p>{text}</p>
      <div className={`${styles.push ?? ''} ${styles.stack ?? ''}`}>
        <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
          Call {office.name}
        </ButtonLink>
        {office.phone !== NATIONAL.phone && (
          <ButtonLink look="call" icon={Phone} href={`tel:${NATIONAL.phone}`}>
            Call 911
          </ButtonLink>
        )}
        <Button
          icon={ArrowLeft}
          onClick={() => {
            if (state === 'answered') closeSos(job)
            void navigate(`/dispatches/${job.id}`, { replace: true })
          }}
        >
          Back to my job
        </Button>
      </div>
    </main>
  )
}
