import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronDown, ChevronRight, LifeBuoy, Megaphone, Phone } from 'lucide-react'
import {
  NEEDS_HELP,
  ROLL_CALLS,
  type RollCallAnswer,
  type RollCallKind,
} from '@bantayog/shared-validators'
import { StatusBar } from '../components/StatusBar'
import { ButtonLink, Sheet, SteadyButton } from '../components/ui'
import { UNDO_MS, useJobs } from '../data/Jobs'
import { NO_JOB } from '../data/outbox'
import { isQuiet, rememberReached, SAFE_NOW, type RollCallNow } from '../data/roll-call'
import { useNow } from '../hooks/useNow'
import { NATIONAL, useOffice } from '../hooks/useOffice'
import { keepBeeping } from '../lib/alarm'
import { currentLanguage, t, translated } from '../lib/language'
import { ago, clock } from '../lib/words'
import styles from './Job.module.css'

/** None for the test: it asks about the sound of the alert, and not about the app's own. */
const BEEPS: Record<RollCallKind, number> = { come: 3, safe: 3, tell: 1, test: 0 }

/** A message this long is read, and not looked at. */
const LONG = 80

const questionOf = (kind: RollCallKind) => ROLL_CALLS[kind][currentLanguage()]

/** With a signal it takes a moment. Only after that is it bad news. */
const SENDING_MS = 4_000

type HelpState = 'heard' | 'sending' | 'unsent'
function helpState({ unsentSince }: RollCallNow, now: number): HelpState {
  if (unsentSince === undefined) return 'heard'
  return now - unsentSince < SENDING_MS ? 'sending' : 'unsent'
}

const HELP_TITLES: Record<HelpState, () => string> = {
  heard: () => t('The office knows you need help'),
  sending: () => t('{what}: Sending…', { what: t(NEEDS_HELP) }),
  unsent: () => t('NOT SENT yet: you need help'),
}

const HELP_WORDS: Record<HelpState, () => string> = {
  heard: () => t('It stays on every screen of the office until somebody reaches you.'),
  sending: () => '',
  unsent: () => t('It sends by itself when the signal is back.'),
}

function titleOf(call: RollCallNow, now: number): string {
  const { kind, office, state, settledBy = office, settledAt = 0 } = call
  const reached = { office: settledBy, time: clock(settledAt) }
  if (state === 'help') return HELP_TITLES[helpState(call, now)]()
  if (state === 'safe') return t('You said: {answer}', { answer: t(SAFE_NOW) })
  if (state === 'reached') return t('{office} says it has reached you, {time}', reached)
  if (state === 'over') return t('{office} reached you, {time}', reached)
  return t(kind === 'tell' ? '{office} tells everyone' : '{office} asks everyone', { office })
}

interface Props {
  call: RollCallNow
  onClose: () => void
}

/**
 * The office asks all of its people at once: who can come, who is safe. Nobody is sent
 * anywhere by it. One question, and every answer is one tap.
 */
function RollCallScreen({ call, onClose, onOver }: Props & { onOver: () => void }) {
  const { state } = call
  const now = useNow(1_000)
  const look = lookOf(call, now) === styles.unsent ? 'unsent' : 'ringing'
  const Icon = ICONS[state]
  return (
    <div className={styles.screen}>
      <StatusBar />
      <div className={`${styles.banner ?? ''} ${styles.asks ?? ''} ${styles[look] ?? ''}`}>
        <Icon size={28} aria-hidden="true" />
        <span role="alert">{titleOf(call, now)}</span>
        <SteadyButton className={styles.later} onClick={onClose}>
          {t('Later')}
        </SteadyButton>
      </div>
      <Content call={call} onClose={onClose} onOver={onOver} />
    </div>
  )
}

function Content({ call, onClose, onOver }: Props & { onOver: () => void }) {
  if (call.state === 'help') return <Help call={call} />
  if (call.state === 'asked' || call.state === 'safe') {
    return <Question call={call} onClose={onClose} />
  }
  return <Reached call={call} onOver={onOver} />
}

function useSay({ id }: RollCallNow) {
  const { tell } = useJobs()
  return (text: RollCallAnswer) => {
    // Help is not held back, not even to be undone.
    const undoFor = text === NEEDS_HELP ? 0 : UNDO_MS
    tell(NO_JOB, [{ kind: 'here', callId: id, text }], { undoFor })
  }
}

/** The whole message, or the question and what the office added to it. */
function Words({ call: { kind, words, at } }: { call: RollCallNow }) {
  const when = ago(at, useNow(1_000))
  if (kind === 'tell') {
    return (
      <>
        <h1 className={words.length > LONG ? styles.long : styles.question}>{words}</h1>
        <p className={styles.soft}>{when}</p>
      </>
    )
  }
  return (
    <>
      <h1 className={styles.question}>{questionOf(kind)}</h1>
      {words && <p className={styles.where}>{words}</p>}
      <p className={styles.soft}>{t('Asked {ago}', { ago: when })}</p>
    </>
  )
}

function Question({ call, onClose }: Props) {
  const { kind, rangAt, state } = call
  const navigate = useNavigate()
  const say = useSay(call)
  const { ref, hasMore } = useHasMore()
  const beeps = state === 'asked' ? BEEPS[kind] : 0
  useEffect(() => (beeps > 0 ? keepBeeping(beeps) : undefined), [beeps, rangAt])
  const answers: readonly RollCallAnswer[] = ROLL_CALLS[kind].answers
  const answer = (text: RollCallAnswer) => {
    say(text)
    // Said again, nothing else would close it.
    if (state === 'safe' && text === SAFE_NOW) onClose()
    // There they see what keeps the phone silent.
    if (text === 'No sound') void navigate('/alerts')
  }
  return (
    <>
      <main ref={ref} className={styles.body}>
        <Words call={call} />
        <CallOffice call={call} />
      </main>
      {hasMore && (
        <p className={styles.below}>
          <ChevronDown size={20} aria-hidden="true" /> {t('More below')}
        </p>
      )}
      <div className={styles.dock}>
        <div className={answers.length > 1 ? styles.answers : styles.stack}>
          {answers.map((text) => (
            <SteadyButton
              key={text}
              onClick={() => {
                answer(text)
              }}
            >
              {t(text)}
            </SteadyButton>
          ))}
        </div>
      </div>
    </>
  )
}

/** "I read it" must not stand under half a message. */
function useHasMore() {
  const ref = useRef<HTMLElement>(null)
  const [hasMore, setHasMore] = useState(false)
  useEffect(() => {
    const body = ref.current
    if (!body) return
    const look = () => {
      setHasMore(body.scrollHeight - body.clientHeight - body.scrollTop > 24)
    }
    look()
    const events = ['scroll', 'resize'] as const
    body.addEventListener(events[0], look)
    window.addEventListener(events[1], look)
    return () => {
      body.removeEventListener(events[0], look)
      window.removeEventListener(events[1], look)
    }
  }, [])
  return { ref, hasMore }
}

/**
 * Stays until somebody at the office has reached them, or they say that they are safe.
 * That is never where the thumb is after "I need help", and it asks first.
 */
function Help({ call }: { call: RollCallNow }) {
  const office = useWhoAsked(call)
  const say = useSay(call)
  const [isAsking, setIsAsking] = useState(false)
  const explained = HELP_WORDS[helpState(call, useNow(1_000))]()
  return (
    <>
      <main className={styles.body}>
        <h1 className={styles.question}>{t('Call them if you can.')}</h1>
        {explained && <p className={styles.where}>{explained}</p>}
        {office.phone !== NATIONAL.phone && (
          <ButtonLink look="call" icon={Phone} href={`tel:${NATIONAL.phone}`}>
            {t('Call 911')}
          </ButtonLink>
        )}
        <SteadyButton
          icon={Check}
          onClick={() => {
            setIsAsking(true)
          }}
        >
          {t('I am safe now')}
        </SteadyButton>
      </main>
      <div className={styles.dock}>
        <CallOffice call={call} />
      </div>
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
              say(SAFE_NOW)
            }}
          >
            {t('Yes, I am safe')}
          </SteadyButton>
        </Sheet>
      )}
    </>
  )
}

/**
 * The office can be wrong, or can have reached somebody else. The thumb may be calling the
 * office when this comes up, so there it still calls the office.
 */
function Reached({ call, onOver }: { call: RollCallNow; onOver: () => void }) {
  const say = useSay(call)
  return (
    <>
      <main className={styles.body}>
        <h1 className={styles.question}>{t('Did they reach you?')}</h1>
        <SteadyButton
          icon={LifeBuoy}
          onClick={() => {
            say(NEEDS_HELP)
          }}
        >
          {t('No, I still need help')}
        </SteadyButton>
        <SteadyButton
          icon={Check}
          onClick={() => {
            rememberReached(call)
            onOver()
          }}
        >
          {t('Yes, they did')}
        </SteadyButton>
      </main>
      <div className={styles.dock}>
        <CallOffice call={call} />
      </div>
    </>
  )
}

/** An agency has a number of its own. Everybody else is called at the office of the town. */
function useWhoAsked({ office: name, phone, townId }: RollCallNow) {
  const office = useOffice(townId)
  return phone ? { name, phone } : office
}

function CallOffice({ call }: { call: RollCallNow }) {
  const { name, phone } = useWhoAsked(call)
  // 911 cannot say whether they have to come to work.
  const isAboutDanger = call.kind === 'safe' || ['help', 'reached', 'over'].includes(call.state)
  if (phone === NATIONAL.phone && !isAboutDanger) return null
  return (
    <ButtonLink look="call" icon={Phone} href={`tel:${phone}`}>
      {t('Call {office}', { office: translated(name) })}
    </ButtonLink>
  )
}

function textOf({ state, kind, words }: RollCallNow): string {
  if (state === 'help') return ''
  if (state === 'reached') return t('Did they reach you?')
  if (state === 'safe') return t('Not any more? Tell the office')
  if (state === 'over') return t('Not so? Tell the office')
  return kind === 'tell' ? words : questionOf(kind)
}

const ICONS = {
  asked: Megaphone,
  help: LifeBuoy,
  reached: LifeBuoy,
  safe: LifeBuoy,
  over: LifeBuoy,
}

function lookOf(call: RollCallNow, now: number): string {
  if (isQuiet(call.state)) return ''
  const isUnsent = call.state === 'help' && helpState(call, now) === 'unsent'
  return (isUnsent ? styles.unsent : styles.ringing) ?? ''
}

function RollCallBar({ call, onOpen }: { call: RollCallNow; onOpen: () => void }) {
  const now = useNow(1_000)
  const Icon = ICONS[call.state]
  return (
    <button
      type="button"
      className={`${styles.other ?? ''} ${styles.strip ?? ''} ${lookOf(call, now)}`}
      onClick={onOpen}
    >
      <Icon size={24} aria-hidden="true" />
      <span>
        <strong className={styles.first}>{titleOf(call, now)}</strong>
        {textOf(call)}
      </span>
      <ChevronRight size={24} aria-hidden="true" />
    </button>
  )
}

/**
 * They are on no job, so it opens by itself. "Later" makes it a bar, and it opens again
 * when the office rings again. Somebody who was sent since then has the job on the screen.
 */
export function useRollCall(): { waiting?: ReactNode; answering?: ReactNode } {
  const { rollCall, open } = useJobs()
  const [choice, setChoice] = useState<{ ring: string; isOpen: boolean; isOver?: true }>()
  const [openBefore, setOpenBefore] = useState<string>()
  if (!rollCall) return {}
  const { id, rangAt, state, settledAt } = rollCall
  const ring = [id, rangAt, state, settledAt].join(' ')
  const turn = (isOpen: boolean) => () => {
    setChoice({ ring, isOpen })
  }
  const mine = choice?.ring === ring ? choice : undefined
  // The phone remembers it, and reads that only now and then.
  const call = mine?.isOver ? { ...rollCall, state: 'over' as const } : rollCall
  const isOpen = mine?.isOpen ?? (open.length === 0 && !isQuiet(state))
  const onOver = () => {
    setChoice({ ring, isOpen: false, isOver: true })
  }
  const { before } = call
  const word = [before?.id, before?.state, before?.answer?.at].join(' ')
  if (before && openBefore === word && !isOpen) {
    const close = () => {
      setOpenBefore(undefined)
    }
    return { answering: <RollCallScreen call={before} onClose={close} onOver={close} /> }
  }
  return isOpen
    ? {
        answering: <RollCallScreen key={ring} call={call} onClose={turn(false)} onOver={onOver} />,
      }
    : {
        waiting: (
          <>
            <RollCallBar call={call} onOpen={turn(true)} />
            {before && (
              <RollCallBar
                call={before}
                onOpen={() => {
                  setOpenBefore(word)
                }}
              />
            )}
          </>
        ),
      }
}
