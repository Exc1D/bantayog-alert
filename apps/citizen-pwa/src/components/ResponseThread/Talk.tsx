import { useState } from 'react'
import { CheckCheck, CircleCheck, PencilLine, Send } from 'lucide-react'
import {
  CITIZEN_ASKS,
  MAX_TALK_WORDS,
  openQuestion,
  type TalkKind,
  type TalkMessage,
} from '@bantayog/shared-validators'
import type { ReportStory } from '../../hooks/useReportHistory.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useWriteToOffice } from '../../hooks/useWriteToOffice.js'
import { MESSAGES, type MessageKey } from '../../utils/translations.js'
import { ErrorNote } from '../ErrorNote.js'
import { FIELD_CLASS } from '../field-class.js'
import type { MyReport } from '../MapTab/types.js'

const CLOCK = new Intl.DateTimeFormat('en-PH', {
  ...{ month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
})

/** One tap is a whole answer. The office gets the English words. */
const ANSWERS: Partial<Record<TalkKind, MessageKey[]>> = {
  yes_no: ['talk.yes', 'talk.no', 'talk.dontKnow'],
  how_many: ['talk.one', 'talk.few', 'talk.many', 'talk.crowd', 'talk.dontKnow'],
}
const SOLVED: MessageKey = 'talk.solved'
const NOT_SOLVED: MessageKey = 'talk.notSolved'
const READY_WORDS = [...Object.values(ANSWERS).flat(), SOLVED, NOT_SOLVED]
const english = (key: MessageKey) => MESSAGES.en[key]

/** What was sent in the office's words, back in the words of this phone. */
function useWordsOf() {
  const { language, t } = useLanguage()
  return ({ from, words, ready }: TalkMessage): string => {
    if (ready) return CITIZEN_ASKS[ready][language === 'fil' ? 'fil' : 'en']
    const key = from === 'citizen' && READY_WORDS.find((one) => english(one) === words)
    return key ? t(key) : words
  }
}

function Bubble({ message, isRead }: { message: TalkMessage; isRead: boolean }) {
  const { t } = useLanguage()
  const wordsOf = useWordsOf()
  const isMine = message.from === 'citizen'
  return (
    <li
      className={`max-w-[88%] rounded-3xl px-4 py-3 ${
        isMine ? 'justify-self-end bg-brand-100' : 'justify-self-start bg-surface-100'
      }`}
    >
      <p className="m-0 text-sm font-bold text-surface-700">
        {t(isMine ? 'talk.you' : 'talk.office')}{' '}
        <time dateTime={new Date(message.at).toISOString()} className="font-medium">
          {CLOCK.format(message.at)}
        </time>
      </p>
      <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-base leading-snug">
        {wordsOf(message)}
      </p>
      {isRead ? (
        <p className="m-0 mt-1 flex items-center gap-1 text-sm text-surface-700">
          <CheckCheck size={16} aria-hidden="true" className="text-brand-600" /> {t('talk.read')}
        </p>
      ) : null}
    </li>
  )
}

interface AskProps {
  question: string
  answers: MessageKey[]
  isSending: boolean
  onAnswer: (key: MessageKey) => void
}

function AnswerCard({ question, answers, isSending, onAnswer }: AskProps) {
  const { t } = useLanguage()
  return (
    <div className="rounded-3xl bg-[#FFC93C] p-5">
      <p className="m-0 font-display text-[1.375rem] font-extrabold leading-tight">{question}</p>
      {answers.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {answers.map((key) => (
            <button
              key={key}
              type="button"
              disabled={isSending}
              onClick={() => {
                onAnswer(key)
              }}
              className="min-h-[52px] rounded-2xl border-0 bg-white px-3 py-2 text-base font-bold leading-tight text-surface-900 disabled:opacity-60"
            >
              {t(key)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function WriteBox({
  isSending,
  isAnswer,
  isWanted,
  onSend,
}: {
  isSending: boolean
  isAnswer: boolean
  /** The next thing to do is to write. Else it is one quiet button. */
  isWanted: boolean
  onSend: (words: string) => Promise<boolean>
}) {
  const { t } = useLanguage()
  const [words, setWords] = useState('')
  const [isOpen, setOpen] = useState(false)
  const label = t(isAnswer ? 'talk.answer' : 'talk.write')
  const send = async () => {
    if (!(await onSend(words.trim()))) return
    setWords('')
    setOpen(false)
  }
  if (!isOpen && !isWanted && words === '') {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true)
        }}
        className="btn btn--secondary btn--full"
      >
        <PencilLine size={20} aria-hidden="true" /> {label}
      </button>
    )
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      <label className="block text-base font-bold">
        {label}
        <textarea
          rows={2}
          maxLength={MAX_TALK_WORDS}
          value={words}
          onChange={(event) => {
            setWords(event.target.value)
          }}
          className={`${FIELD_CLASS} py-3`}
        />
      </label>
      <p className="m-0 mt-1 text-[0.9375rem] leading-snug text-surface-700">{t('talk.hint')}</p>
      <button
        type="submit"
        disabled={isSending || words.trim() === ''}
        className="btn btn--primary btn--full mt-3"
      >
        <Send size={20} aria-hidden="true" /> {t(isSending ? 'common.sending' : 'talk.send')}
      </button>
    </form>
  )
}

const OVER: readonly string[] = ['resolved', 'closed']
export const asksIfSolved = ({ status }: MyReport) => OVER.includes(status)

/** They say how it ended. Only the newest answer counts, and a new ending asks again. */
function solvedAnswer(talk: TalkMessage[], report: MyReport): boolean | undefined {
  const since = report.lastStatusAt ?? 0
  return talk.filter(({ at, isSolved }) => isSolved !== undefined && at >= since).pop()?.isSolved
}

/** Questions of the office and answers of the person who reported, about one report. */
export function Talk({ report, story }: { report: MyReport; story: ReportStory }) {
  const { t } = useLanguage()
  const wordsOf = useWordsOf()
  const { sent, isSending, problem, write } = useWriteToOffice(report.publicRef)
  const known = new Set(story.talk.map(({ id }) => id))
  const talk = [...story.talk, ...sent.filter(({ id }) => !known.has(id))]
  const question = openQuestion(talk)
  const isOver = asksIfSolved(report)
  const solved = isOver ? solvedAnswer(talk, report) : undefined
  const seenAt = story.officeSeenAt ?? 0
  const lastMine = talk.filter(({ from }) => from === 'citizen').pop()

  return (
    <section aria-labelledby="talk-heading" className="grid grid-cols-1 gap-3 text-surface-900">
      <h2
        id="talk-heading"
        className="m-0 font-display text-[1.375rem] font-extrabold leading-tight"
      >
        {t('talk.title')}
      </h2>
      {talk.length > 0 ? (
        <ol aria-live="polite" className="m-0 grid list-none grid-cols-1 gap-2 p-0">
          {talk
            .filter((message) => message !== question)
            .map((message) => (
              <Bubble
                key={message.id}
                message={message}
                isRead={message === lastMine && message.at <= seenAt}
              />
            ))}
        </ol>
      ) : null}
      {question ? (
        <AnswerCard
          question={wordsOf(question)}
          answers={ANSWERS[question.kind] ?? []}
          isSending={isSending}
          onAnswer={(key) => void write({ words: english(key) })}
        />
      ) : null}
      {isOver && solved === undefined ? (
        <AnswerCard
          question={t('talk.solvedAsk')}
          answers={[SOLVED, NOT_SOLVED]}
          isSending={isSending}
          onAnswer={(key) => void write({ words: english(key), isSolved: key === SOLVED })}
        />
      ) : null}
      {solved === undefined ? null : (
        <p role="status" className="m-0 flex items-start gap-2 text-base font-bold leading-snug">
          <CircleCheck size={22} aria-hidden="true" className="shrink-0 text-brand-600" />
          {t(solved ? 'talk.thanks' : 'talk.officeKnows')}
        </p>
      )}
      {problem ? <ErrorNote message={problem} /> : null}
      <WriteBox
        isSending={isSending}
        isAnswer={question !== undefined}
        isWanted={question?.kind === 'words' || solved === false}
        onSend={(words) => write({ words })}
      />
    </section>
  )
}
