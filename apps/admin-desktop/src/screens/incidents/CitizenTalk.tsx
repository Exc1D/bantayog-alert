import { useState } from 'react'
import { Check, MessageSquareText, MessageSquareWarning, RotateCcw, Send } from 'lucide-react'
import {
  CITIZEN_ASKS,
  MAX_TALK_WORDS,
  openQuestion,
  type CitizenAsk,
  type TalkMessage,
} from '@bantayog/shared-validators'
import { openAgain, readCitizen, writeToCitizen } from '../../data/actions'
import { useNow } from '../../data/useNow'
import { useTalk, type Talk } from '../../data/useTalk'
import type { Incident } from '../../lib/incidents'
import type { Say } from '../../services/callables'
import { ago } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button, TextArea, TickRow } from '../../ui/ui'

const ASKS = Object.entries(CITIZEN_ASKS) as [CitizenAsk, { en: string }][]

function Words({ message, isOpen }: { message: TalkMessage; isOpen: boolean }) {
  const now = useNow(60_000)
  const isOurs = message.from === 'office'
  return (
    <li className={`max-w-[88%] rounded-xl px-3 py-2 ${isOurs ? 'ml-auto bg-info/15' : 'bg-base'}`}>
      <p className="text-[13px] font-semibold text-soft">
        {isOurs ? 'We wrote' : 'The citizen wrote'} {ago(message.at, now)}
      </p>
      <p className="whitespace-pre-wrap break-words text-[16px]">{message.words}</p>
      {isOpen && (
        <p className="text-[14px] font-semibold text-warn">
          {message.noRing
            ? 'Their phone did not ring. They see it when they open the app. In a hurry? Call them.'
            : 'No answer yet.'}
        </p>
      )}
    </li>
  )
}

interface Facing {
  incident: Incident
  talk: Talk
  news: string | null
}

function Composer({ incident, talk, onDone }: Omit<Facing, 'news'> & { onDone: () => void }) {
  const [words, setWords] = useState('')
  const [needsAnswer, setNeedsAnswer] = useState(true)
  const [busy, run] = useAction()
  const send = (say: Say) => {
    void run(async () => {
      await writeToCitizen(incident.id, talk.readUpTo, say)
      onDone()
    }, 'Sent to the citizen.')
  }
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1 text-[14px] font-semibold text-soft">
          One press sends it. They see it in their own language.
        </p>
        <div className="flex flex-wrap gap-2">
          {ASKS.map(([ready, { en }]) => (
            <Button
              key={ready}
              disabled={busy}
              className="text-left"
              onClick={() => {
                send({ ready })
              }}
            >
              {en}
            </Button>
          ))}
        </div>
      </div>
      <TextArea
        label="Or write it yourself, in the words they use"
        rows={2}
        maxLength={MAX_TALK_WORDS}
        value={words}
        onChange={(event) => {
          setWords(event.target.value)
        }}
      />
      <TickRow
        label="Ask them to answer"
        checked={needsAnswer}
        onChange={() => {
          setNeedsAnswer(!needsAnswer)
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
        <Button look="bare" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/** They say that it is not over, and it stands as finished. */
function OpenAgain({ incident, talk }: Omit<Facing, 'news'>) {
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

function ReadIt({ incident, talk }: Omit<Facing, 'news'>) {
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

const CAN_OPEN_AGAIN = ['resolved', 'closed']

/** Why it stands out, or null while nobody waits for us. */
function whatIsNew({ citizen }: Incident, isNew: boolean): string | null {
  if (isNew && citizen?.isNotSolved) return 'The citizen says it is not solved'
  if (isNew) return 'The citizen wrote to you'
  return citizen ? 'Someone whose report was joined wrote to you. Look below' : null
}

function Answers({ incident, talk, news, onWrite }: Facing & { onWrite: () => void }) {
  const asksAgain = incident.citizen?.isNotSolved && CAN_OPEN_AGAIN.includes(incident.status)
  return (
    <div className="flex flex-wrap gap-2">
      {asksAgain && <OpenAgain incident={incident} talk={talk} />}
      <Button look={news && !asksAgain ? 'act' : 'plain'} onClick={onWrite}>
        <MessageSquareText size={18} aria-hidden="true" />
        {news ? 'Write back' : 'Write to the citizen'}
      </Button>
      {talk.isNew && <ReadIt incident={incident} talk={talk} />}
    </div>
  )
}

/** All that was written, and what can be done about it. */
function Conversation({ incident, talk, news }: Facing) {
  const { messages } = talk
  const [writing, setWriting] = useState(false)
  const question = openQuestion(messages)
  const write = (on: boolean) => () => {
    setWriting(on)
  }
  return (
    <>
      {messages.length > 0 && (
        <ol aria-live="polite" className="max-h-80 space-y-2 overflow-y-auto">
          {messages.map((message) => (
            <Words key={message.id} message={message} isOpen={message === question} />
          ))}
        </ol>
      )}
      {writing ? (
        <Composer incident={incident} talk={talk} onDone={write(false)} />
      ) : (
        <Answers incident={incident} talk={talk} news={news} onWrite={write(true)} />
      )}
    </>
  )
}

/** Asks and answers between this office and one person who reported. */
export function CitizenTalk({ incident }: { incident: Incident }) {
  const talk = useTalk(incident)
  if (!talk) return null
  const { hasApp, isNew } = talk
  const news = whatIsNew(incident, isNew)
  if (!hasApp) {
    return (
      <p className={`text-[14px] ${news ? 'font-semibold text-warn' : 'text-quiet'}`}>
        {news ?? 'This came by phone call, so you cannot write to them. Call them.'}
      </p>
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
      <Conversation incident={incident} talk={talk} news={news} />
    </section>
  )
}
