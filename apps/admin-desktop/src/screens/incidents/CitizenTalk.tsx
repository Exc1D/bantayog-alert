import { useRef, useState } from 'react'
import {
  Check,
  MessageSquareText,
  MessageSquareWarning,
  PhoneCall,
  RotateCcw,
  Send,
  ShieldAlert,
} from 'lucide-react'
import {
  CITIZEN_ASKS,
  dangerIn,
  MAX_TALK_WORDS,
  openQuestion,
  type CitizenAsk,
  type TalkMessage,
} from '@bantayog/shared-validators'
import { calledCitizen, openAgain, readCitizen, writeToCitizen } from '../../data/actions'
import { useNow } from '../../data/useNow'
import { useTalk, type Talk } from '../../data/useTalk'
import { useUnsent } from '../../data/useUnsent'
import type { Incident } from '../../lib/incidents'
import type { IdempotencyKey, Say } from '../../services/callables'
import { ago } from '../../lib/words'
import { useAction, useNotices } from '../../ui/Notices'
import { Button, TextArea, TickRow } from '../../ui/ui'
import { askedBefore } from './CitizenWords'
import { Reporter } from './Reporter'

interface Done {
  onDone: () => void
}

const ASKS = Object.entries(CITIZEN_ASKS) as [CitizenAsk, { en: string }][]

function Words({ message, messages }: { message: TalkMessage; messages: TalkMessage[] }) {
  const now = useNow(60_000)
  const state = stateOf(message, messages)
  const question = askedBefore(messages, message)
  const danger = dangerIn(messages, message)
  const isOurs = message.from === 'office'
  const who = isOurs ? (message.office ?? 'We') : 'The citizen'
  return (
    <li className={`max-w-[88%] rounded-xl px-3 py-2 ${isOurs ? 'ml-auto bg-info/15' : 'bg-base'}`}>
      <p className="text-[13px] font-semibold text-soft">
        {who} wrote {message.toAll && 'to everyone who waits, '}
        {ago(message.at, now)}
      </p>
      {danger && <p className="font-semibold text-alarm">{danger}.</p>}
      {question && <p className="break-words text-soft">{question.words}</p>}
      <p
        className={`whitespace-pre-wrap break-words text-[16px] ${question ? 'font-semibold' : ''}`}
      >
        {message.words}
      </p>
      {state && <p className="text-[14px] font-semibold text-warn">{state}</p>}
    </li>
  )
}

const NO_RING = 'Their phone did not ring. They see this when they open the app.'

/** Until the citizen writes, we do not know that they saw it. */
function stateOf(message: TalkMessage, messages: TalkMessage[]): string | undefined {
  const isAnswered = messages
    .slice(messages.indexOf(message))
    .some(({ from }) => from === 'citizen')
  if (isAnswered) return undefined
  if (message.noRing) return NO_RING
  return message === openQuestion(messages) ? 'No answer yet.' : undefined
}

interface Facing {
  incident: Incident
  talk: Talk
  news: string | null
  /** Opens the window where who is in danger is written down. */
  onCorrect?: (() => void) | undefined
}

/** Sends it once, also when the first answer was lost and somebody presses again. */
function useSay({ incident, talk }: Pick<Facing, 'incident' | 'talk'>, onDone: () => void) {
  const notices = useNotices()
  const [busy, run] = useAction()
  const tried = useRef<{ said: string; readUpTo: number; key: IdempotencyKey } | null>(null)
  const send = (say: Say) => {
    const said = JSON.stringify(say)
    if (tried.current?.said !== said) {
      tried.current = { said, readUpTo: talk.readUpTo, key: crypto.randomUUID() }
    }
    const { readUpTo, key } = tried.current
    void run(async () => {
      const { hasRung } = await writeToCitizen(incident.id, readUpTo, say, key)
      tried.current = null
      if (hasRung) notices.done('Sent to the citizen.')
      else notices.warned('Written down, but their phone did not ring. In a hurry? Call them.')
      onDone()
    })
  }
  return { busy, send }
}

function ReadyAsks({ disabled, onAsk }: { disabled: boolean; onAsk: (ready: CitizenAsk) => void }) {
  return (
    <div>
      <p className="mb-1 text-[14px] font-semibold text-soft">
        One press sends it. They see it in their own language.
      </p>
      <div className="flex flex-wrap gap-2">
        {ASKS.map(([ready, { en }]) => (
          <Button
            key={ready}
            disabled={disabled}
            className="text-left"
            onClick={() => {
              onAsk(ready)
            }}
          >
            {en}
          </Button>
        ))}
      </div>
    </div>
  )
}

const CAN_OPEN_AGAIN = ['resolved', 'closed']

const saysNotSolved = ({ citizen, status }: Incident) =>
  citizen?.isNotSolved === true && CAN_OPEN_AGAIN.includes(status)

function Composer({ incident, talk, onDone }: Pick<Facing, 'incident' | 'talk'> & Done) {
  const {
    unsent: { words, needsAnswer },
    set,
    forget,
  } = useUnsent(incident.id)
  const close = () => {
    forget()
    onDone()
  }
  const { busy, send } = useSay({ incident, talk }, close)
  // Why it stays closed is no question, and the box for it must not be far down.
  const isOver = saysNotSolved(incident)
  return (
    <div className="space-y-3">
      {!isOver && (
        <ReadyAsks
          disabled={busy}
          onAsk={(ready) => {
            send({ ready })
          }}
        />
      )}
      <TextArea
        label={isOver ? 'Why does it stay closed?' : 'Or write it yourself, in the words they use'}
        rows={2}
        maxLength={MAX_TALK_WORDS}
        value={words}
        onChange={(event) => {
          set({ words: event.target.value, needsAnswer })
        }}
      />
      <TickRow
        label="Ask them to answer"
        checked={needsAnswer}
        onChange={() => {
          set({ words, needsAnswer: !needsAnswer })
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          look="act"
          busy={busy}
          disabled={words.trim() === ''}
          onClick={() => {
            send({ words: words.trim(), needsAnswer })
          }}
        >
          <Send size={18} aria-hidden="true" /> Send to the citizen
        </Button>
        <Button look="bare" onClick={close}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/** They say that it is not over, and it stands as finished. */
function OpenAgain({ incident, talk }: Pick<Facing, 'incident' | 'talk'>) {
  const [busy, run] = useAction()
  return (
    <Button
      look="act"
      busy={busy}
      onClick={() => {
        void run(async () => {
          await openAgain(incident, 'The citizen says that it is not solved')
          await readCitizen(incident.id, talk.readUpTo)
        }, 'Open again. Now choose who should go.')
      }}
    >
      <RotateCcw size={18} aria-hidden="true" /> Open it again
    </Button>
  )
}

/** They said no, somebody called them, and it is fine now. Nobody has to type that. */
function Called({ incident, talk }: Pick<Facing, 'incident' | 'talk'>) {
  const [busy, run] = useAction()
  return (
    <Button
      busy={busy}
      onClick={() => {
        void run(
          () => calledCitizen(incident.id, talk.readUpTo),
          'Noted in the history. It stays closed.',
        )
      }}
    >
      <PhoneCall size={18} aria-hidden="true" /> We called. It stays closed
    </Button>
  )
}

function ReadIt({ incident, talk }: Pick<Facing, 'incident' | 'talk'>) {
  const [busy, run] = useAction()
  return (
    <Button
      busy={busy}
      onClick={() => {
        void run(
          () => readCitizen(incident.id, talk.readUpTo),
          'Noted. The citizen can see that you read it.',
        )
      }}
    >
      <Check size={18} aria-hidden="true" /> We read it
    </Button>
  )
}

/** Why it stands out, or null while nobody waits for us. */
function whatIsNew({ citizen }: Incident, isNew: boolean): string | null {
  if (isNew && citizen?.isNotSolved) return 'The citizen says it is not solved'
  if (isNew) return 'The citizen wrote to you'
  return citizen ? 'Someone whose report was joined wrote to you. Look below' : null
}

const writeLabel = (isNews: boolean, asksAgain: boolean) =>
  asksAgain ? 'Write why it stays closed' : isNews ? 'No answer? Write back' : 'Write to them'

function Answers({ incident, talk, news, onCorrect, onWrite }: Facing & { onWrite: () => void }) {
  const isNew = talk.unread.length > 0
  const asksAgain = saysNotSolved(incident)
  return (
    <div className="flex flex-wrap gap-2">
      {asksAgain && <OpenAgain incident={incident} talk={talk} />}
      {isNew && <Reporter incidentId={incident.id} isNext={!asksAgain} />}
      {asksAgain && <Called incident={incident} talk={talk} />}
      <Button onClick={onWrite}>
        <MessageSquareText size={18} aria-hidden="true" />
        {writeLabel(news !== null, asksAgain)}
      </Button>
      {isNew && onCorrect && (
        <Button onClick={onCorrect}>
          <ShieldAlert size={18} aria-hidden="true" /> Write down who is in danger
        </Button>
      )}
      {isNew && !asksAgain && <ReadIt incident={incident} talk={talk} />}
    </div>
  )
}

/** All that was written, and what can be done about it. */
function Conversation(facing: Facing) {
  const { incident, talk, news } = facing
  const { messages } = talk
  const { unsent } = useUnsent(incident.id)
  // It goes on where somebody was called away.
  const [writing, setWriting] = useState(unsent.words !== '')
  const write = (on: boolean) => () => {
    setWriting(on)
  }
  // Calling is faster, so nothing here may look like the first thing to do.
  if (messages.length === 0 && !news && !writing) {
    return (
      <Button onClick={write(true)}>
        <MessageSquareText size={18} aria-hidden="true" /> Call does not get through? Write
      </Button>
    )
  }
  const Icon = news ? MessageSquareWarning : MessageSquareText
  const look = news ? 'border-2 border-warn bg-warn/10' : 'border border-line bg-raised'
  return (
    <section
      aria-label="Messages with the citizen"
      className={`w-full space-y-3 rounded-xl px-4 py-3 ${look}`}
    >
      <h2 className="flex items-center gap-2 text-[17px] font-bold">
        <Icon size={20} className="shrink-0" aria-hidden="true" />
        {news ?? 'Messages with the citizen'}
      </h2>
      {messages.length > 0 && (
        <ol aria-live="polite" className="max-h-80 space-y-2 overflow-y-auto">
          {messages.map((message) => (
            <Words key={message.id} message={message} messages={messages} />
          ))}
        </ol>
      )}
      {writing ? (
        <Composer incident={incident} talk={talk} onDone={write(false)} />
      ) : (
        <Answers {...facing} onWrite={write(true)} />
      )}
    </section>
  )
}

/** Asks and answers between this office and one person who reported. */
export function CitizenTalk({ incident, onCorrect }: Pick<Facing, 'incident' | 'onCorrect'>) {
  const talk = useTalk(incident)
  if (!talk || incident.isFromTeam) return null
  const news = whatIsNew(incident, talk.unread.length > 0)
  if (!talk.hasApp) {
    return (
      <p className={`text-[14px] ${news ? 'font-semibold text-warn' : 'text-quiet'}`}>
        {news ?? 'This came by phone call, so you cannot write to them. Call them.'}
      </p>
    )
  }
  return <Conversation incident={incident} talk={talk} news={news} onCorrect={onCorrect} />
}
