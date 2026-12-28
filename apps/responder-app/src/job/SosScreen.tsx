import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, MapPinOff, Phone, Siren } from 'lucide-react'
import { Button, ButtonLink } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { isWorking, type JobNow } from '../data/job'
import { usePlaceSent } from '../data/place-sent'
import { useNow } from '../hooks/useNow'
import { NATIONAL, useOffice } from '../hooks/useOffice'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { clock } from '../lib/words'
import type { SosState } from './sos'
import styles from './Job.module.css'

const WORDS: Record<Exclude<SosState, 'none'>, { title: Words; text: Words }> = {
  sending: {
    title: 'NOT SENT YET. Trying…',
    text: 'Call now if you can. If not, move to where there is signal. This phone keeps trying.',
  },
  refused: { title: 'The office did NOT get your SOS', text: 'Call now.' },
  open: {
    title: 'The office has your SOS',
    text: 'Get to a safe place first. Then call them, or wait for their call.',
  },
  answered: { title: 'The office answered your SOS', text: 'If you cannot reach them, call 911.' },
}

/** For the office, which reads English. */
const SAFE = 'I am safe now'
const saidSafe = ({ says, waiting, sosAt = 0 }: JobNow) =>
  (says?.text === SAFE && says.at >= sosAt) ||
  waiting.some(({ update }) => update.kind === 'say' && update.text === SAFE)

/** Never says "help is coming": this phone cannot know that. */
export function SosScreen({ job, state }: { job: JobNow; state: Exclude<SosState, 'none'> }) {
  const navigate = useNavigate()
  const { callForHelp, closeSos, tell } = useJobs()
  const { title, text } = WORDS[state]
  const at = state === 'open' ? job.sosAt : state === 'answered' ? job.sosAnsweredAt : undefined
  const home = isWorking(job.now) ? `/dispatches/${job.id}` : '/'
  const goHome = () => void navigate(home, { replace: true })
  const isSafe = saidSafe(job)
  return (
    <main className={styles.sos}>
      <h1 role="alert">{t(title)}</h1>
      {at !== undefined && at > 0 && <p>{clock(at)}</p>}
      <p>{t(text)}</p>
      {state !== 'answered' && <WhereAmI />}
      {isSafe && state !== 'answered' && (
        <p>{t('You said that you are safe. The office still calls to be sure.')}</p>
      )}
      <div className={`${styles.push ?? ''} ${styles.stack ?? ''}`}>
        <Numbers townId={job.townId} />
        {state === 'refused' && (
          <Button
            icon={Siren}
            onClick={() => {
              callForHelp(job)
            }}
          >
            {t('Send SOS again')}
          </Button>
        )}
        {(state === 'open' || state === 'refused') && !isSafe && (
          <Button
            icon={Check}
            onClick={() => {
              tell(job.id, [{ kind: 'say', text: SAFE }])
              // The office has an open SOS to answer. A refused one ends here.
              if (state === 'open') return
              closeSos(job)
              goHome()
            }}
          >
            {t('I am safe now')}
          </Button>
        )}
        <Button
          icon={ArrowLeft}
          onClick={() => {
            if (state === 'answered') closeSos(job)
            goHome()
          }}
        >
          {home === '/' ? t('Back') : t('Back to my job')}
        </Button>
      </div>
    </main>
  )
}

function Numbers({ townId }: { townId: string }) {
  const office = useOffice(townId)
  return (
    <>
      <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
        {t('Call {office}', { office: translated(office.name) })}
      </ButtonLink>
      {office.phone !== NATIONAL.phone && (
        <ButtonLink look="call" icon={Phone} href={`tel:${NATIONAL.phone}`}>
          {t('Call 911')}
        </ButtonLink>
      )}
    </>
  )
}

const OLD_MS = 3 * 60_000

/** They think that the office can see them. If it cannot, that must be said. */
function WhereAmI() {
  const { at, isRefused } = usePlaceSent()
  const now = useNow(5_000)
  if (!isRefused && at !== null && now - at < OLD_MS) return null
  return (
    <p className={styles.lost}>
      <MapPinOff size={24} aria-hidden="true" />
      <span>
        {isRefused
          ? t('The office does not know where you are. Tell them when you call.')
          : t('The office may not know where you are now. Tell them when you call.')}
      </span>
    </p>
  )
}
