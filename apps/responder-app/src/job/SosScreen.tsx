import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, CheckCheck, CloudOff, Eye, MapPinOff, Phone, Siren } from 'lucide-react'
import { ButtonLink, Sheet, SteadyButton } from '../components/ui'
import { useJobs } from '../data/Jobs'
import { suspectLine } from '../data/dead-line'
import { isWorking, PRACTICE_JOB, type JobNow } from '../data/job'
import { usePlaceSent } from '../data/place-sent'
import { useNow } from '../hooks/useNow'
import { NATIONAL, useOffice } from '../hooks/useOffice'
import type { Words } from '../lib/filipino'
import { t, translated } from '../lib/language'
import { clock } from '../lib/words'
import { RealDanger } from '../practice/RealDanger'
import { isUnsent, SAFE, saidSafe, type SosState } from './sos'
import styles from './Job.module.css'

/** They may be waiting for a call here, so a line that died must show soon. */
const LOOK_AGAIN_MS = 5_000

type Shown = Exclude<SosState, 'none'>

const WORDS: Record<Shown, { title: Words; text: Words }> = {
  sending: {
    title: 'SOS NOT SENT yet. Trying…',
    text: 'Call now if you can. If not, move to where there is signal. This phone keeps trying.',
  },
  refused: { title: 'The office did NOT get your SOS', text: 'Call now.' },
  open: {
    title: 'The office has your SOS',
    text: 'Get to a safe place first. Then call them, or wait for their call.',
  },
  answered: { title: 'The office answered your SOS', text: 'If you cannot reach them, call 911.' },
}

const ANSWERS: Record<NonNullable<JobNow['sosOutcome']>, Words> = {
  safe: 'They wrote down that you are safe.',
  help_there: 'They wrote down that help is with you.',
}

/**
 * Never says "help is coming": this phone cannot know that. The buttons to call
 * stay in one place, whatever happens to the SOS while the thumb is on its way.
 */
export function SosScreen({ job, state }: { job: JobNow; state: Shown }) {
  const navigate = useNavigate()
  const { closeSos } = useJobs()
  const home = isWorking(job.now) ? `/dispatches/${job.id}` : '/'
  useEffect(() => {
    suspectLine()
    const timer = setInterval(suspectLine, LOOK_AGAIN_MS)
    return () => {
      clearInterval(timer)
    }
  }, [])
  const goHome = () => void navigate(home, { replace: true })
  return (
    <main className={styles.sos}>
      <div className={styles.sosBody}>
        <div className={`${styles.sosTitle ?? ''} ${isUnsent(state) ? (styles.unsent ?? '') : ''}`}>
          {isUnsent(state) ? <CloudOff size={36} /> : <CheckCheck size={36} />}
          <h1 role="alert">{t(WORDS[state].title)}</h1>
        </div>
        <When job={job} state={state} />
        {state === 'answered' && job.sosOutcome && <p>{t(ANSWERS[job.sosOutcome])}</p>}
        <WhatNow job={job} state={state} />
        {job.id === PRACTICE_JOB ? <RealDanger /> : state !== 'answered' && <WhereAmI />}
        <HowAmI job={job} state={state} onOver={goHome} />
      </div>
      <div className={`${styles.sosDock ?? ''} ${isUnsent(state) ? (styles.callNow ?? '') : ''}`}>
        <Numbers townId={job.townId} />
        <SteadyButton
          icon={ArrowLeft}
          onClick={() => {
            if (state === 'answered') closeSos(job)
            goHome()
          }}
        >
          {home === '/' ? t('Back') : t('Back to my job')}
        </SteadyButton>
      </div>
    </main>
  )
}

function When({ job, state }: { job: JobNow; state: Shown }) {
  if (state === 'open' && job.sosAt) {
    return <p>{t('It got there at {time}.', { time: clock(job.sosAt) })}</p>
  }
  if (state === 'answered' && job.sosAnsweredAt) {
    return <p>{t('They answered at {time}.', { time: clock(job.sosAnsweredAt) })}</p>
  }
  return null
}

function WhatNow({ job, state }: { job: JobNow; state: Shown }) {
  const { line } = useJobs()
  const isThere = state === 'open' || state === 'answered'
  // Then nothing that this screen says about the office is sure to be the newest.
  if (line === 'lost' && isThere) return <CutOff />
  if (state !== 'open') return <p>{t(WORDS[state].text)}</p>
  return (
    <>
      <Seen at={job.sosSeenAt} />
      <p>
        {saidSafe(job)
          ? t('You said that you are safe. The office still calls to be sure.')
          : t(WORDS.open.text)}
      </p>
    </>
  )
}

function CutOff() {
  return (
    <p className={styles.lost} role="alert">
      <CloudOff size={24} aria-hidden="true" />
      <span>
        {t('No signal now. They cannot call you. Move to where there is signal, or try to call.')}
      </span>
    </p>
  )
}

/** Has a person looked at it? Until then, calling is the only thing that is sure. */
function Seen({ at }: { at: number | undefined }) {
  return (
    <p className={at === undefined ? styles.unopened : styles.seen}>
      <Eye size={24} aria-hidden="true" />
      <span>
        {at === undefined
          ? t('Nobody there has opened it yet. Call them.')
          : t('Somebody there opened it, {time}.', { time: clock(at) })}
      </span>
    </p>
  )
}

/** Safe, or in danger again. Neither can be said by a thumb that wanted to call. */
function HowAmI({ job, state, onOver }: { job: JobNow; state: Shown; onOver: () => void }) {
  const { callForHelp, closeSos, tell } = useJobs()
  const [isAsking, setIsAsking] = useState(false)
  const isSafe = saidSafe(job)
  const again: Partial<Record<Shown, Words>> = {
    refused: 'Send SOS again',
    answered: 'I am in danger again',
    ...(isSafe && { open: 'I am in danger again' }),
  }
  const words = again[state]
  return (
    <div className={`${styles.push ?? ''} ${styles.stack ?? ''}`}>
      {words && (
        <SteadyButton
          key={words}
          icon={Siren}
          onClick={() => {
            callForHelp(job)
          }}
        >
          {t(words)}
        </SteadyButton>
      )}
      {(state === 'open' || state === 'refused') && !isSafe && (
        <SteadyButton
          icon={Check}
          onClick={() => {
            setIsAsking(true)
          }}
        >
          {t('I am safe now')}
        </SteadyButton>
      )}
      {isAsking && (
        <Sheet
          title={t('Are you safe now?')}
          back="No, I still need help"
          onClose={() => {
            setIsAsking(false)
          }}
        >
          <SteadyButton
            icon={Check}
            onClick={() => {
              setIsAsking(false)
              tell(job.id, [{ kind: 'say', text: SAFE }])
              // The office has an open SOS to answer. A refused one ends here.
              if (state === 'open') return
              closeSos(job)
              onOver()
            }}
          >
            {t('Yes, I am safe')}
          </SteadyButton>
        </Sheet>
      )}
    </div>
  )
}

function Numbers({ townId }: { townId: string }) {
  const office = useOffice(townId)
  return (
    <div className={office.phone === NATIONAL.phone ? '' : styles.two}>
      {office.phone !== NATIONAL.phone && (
        <ButtonLink look="call" icon={Phone} href={`tel:${office.phone}`}>
          {t('Call {office}', { office: translated(office.name) })}
        </ButtonLink>
      )}
      <ButtonLink look="call" icon={Phone} href={`tel:${NATIONAL.phone}`}>
        {t('Call 911')}
      </ButtonLink>
    </div>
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
