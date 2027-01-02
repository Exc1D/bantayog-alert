import { useRef, useState, type ReactNode } from 'react'
import { CircleCheck } from 'lucide-react'
import {
  MAX_UNREAD,
  openQuestion,
  saidDanger,
  unreadOf,
  type TalkMessage,
} from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { LiveStory } from '../../hooks/useReportHistory.js'
import { useWriteToOffice } from '../../hooks/useWriteToOffice.js'
import { isFinished, isWordMissing, solvedAnswer } from '../../lib/report-talk.js'
import type { MessageKey } from '../../utils/translations.js'
import { ErrorNote } from '../ErrorNote.js'
import type { MyReport } from '../MapTab/types.js'
import {
  AnswerCard,
  answersTo,
  Call911,
  DangerCard,
  english,
  MissingWords,
  NOT_SOLVED,
  SOLVED,
  useWordsOf,
} from './answers.js'
import { Bubbles } from './Bubbles.js'
import { WriteBox } from './WriteBox.js'

type Answer = (key: MessageKey, isSolved?: boolean) => void

interface FirstProps {
  report: MyReport
  story: LiveStory
  question: TalkMessage | undefined
  isSending: boolean
  onAnswer: Answer
}

/** What matters most right now: get the words, answer them, or call 911. */
function First({ report, story, question, isSending, onAnswer }: FirstProps): ReactNode {
  const { t } = useLanguage()
  const wordsOf = useWordsOf()
  if (isWordMissing(report, story.talk)) {
    return <MissingWords hasFailed={story.hasFailed} onRetry={story.retry} />
  }
  if (saidDanger(story.talk)) return <DangerCard />
  if (question) {
    return (
      <AnswerCard
        key={question.id}
        question={wordsOf(question)}
        answers={answersTo(question)}
        isSending={isSending}
        onAnswer={onAnswer}
      />
    )
  }
  if (!isFinished(report) || solvedAnswer(story.talk, report)) return null
  return (
    <AnswerCard
      question={t('talk.solvedAsk')}
      answers={[SOLVED, NOT_SOLVED]}
      isSending={isSending}
      onAnswer={(key) => {
        onAnswer(key, key === SOLVED)
      }}
    />
  )
}

function Ending({ answer, asksMore }: { answer: TalkMessage; asksMore: boolean }) {
  const { t } = useLanguage()
  return (
    <p role="status" className="m-0 flex items-start gap-2 text-base font-bold leading-snug">
      {answer.isSolved ? (
        <CircleCheck size={22} aria-hidden="true" className="shrink-0 text-brand-600" />
      ) : null}
      {t(answer.isSolved ? 'talk.thanks' : 'talk.notSolvedSent')}
      {asksMore ? ` ${t('talk.whatIsWrong')}` : null}
    </p>
  )
}

/** What the conversation still waits for. */
function whatIsOpen(report: MyReport, { talk, officeSeenAt }: LiveStory) {
  const question = openQuestion(talk)
  const ending = solvedAnswer(talk, report)
  const isFull = unreadOf(talk, officeSeenAt).length >= MAX_UNREAD
  // Said no, and not yet what is wrong. Never asked when they may not write the answer.
  const asksMore = !isFull && ending?.isSolved === false && talk.at(-1) === ending
  return {
    ...{ question, ending, asksMore },
    isFull,
    isWanted: question?.kind === 'words' || asksMore,
  }
}

/** Questions of the office and answers of the person who reported, about one report. */
export function Talk({ report, story }: { report: MyReport; story: LiveStory }) {
  const { t } = useLanguage()
  const heading = useRef<HTMLHeadingElement>(null)
  const { isSending, problem, write } = useWriteToOffice(report.publicRef, story)
  const { talk, officeSeenAt = 0 } = story
  const { question, ending, asksMore, isFull, isWanted } = whatIsOpen(report, story)
  // What went wrong is said next to what was pressed.
  const [from, setFrom] = useState<'card' | 'box'>('card')
  // The button that was pressed is gone then, and a keyboard must not start over.
  const send = async (said: Parameters<typeof write>[0], by: typeof from) => {
    setFrom(by)
    const isSent = await write(said)
    if (isSent) heading.current?.focus({ preventScroll: true })
    return isSent
  }
  const box = isFull ? (
    <div className="grid gap-3">
      <p className="m-0 text-base font-bold leading-snug">{t('talk.tooMany')}</p>
      {/* While it is open, 911 already stands right under this. */}
      {isFinished(report) && <Call911 />}
    </div>
  ) : (
    <WriteBox
      publicRef={report.publicRef}
      isSending={isSending}
      label={question ? 'talk.answer' : 'talk.write'}
      isWanted={isWanted}
      problem={from === 'box' ? problem : null}
      onSend={(words) => send({ words }, 'box')}
    />
  )

  return (
    <section aria-labelledby="talk-heading" className="grid grid-cols-1 gap-3 text-surface-900">
      <h2
        ref={heading}
        tabIndex={-1}
        id="talk-heading"
        className="m-0 font-display text-[1.375rem] font-extrabold leading-tight focus:outline-none"
      >
        {t('talk.title')}
      </h2>
      <div aria-live="polite" className="empty:hidden">
        <First
          {...{ report, story, question, isSending }}
          onAnswer={(key, isSolved) =>
            void send(
              {
                words: english(key),
                ...(isSolved === undefined ? question && { answers: question.id } : { isSolved }),
              },
              'card',
            )
          }
        />
      </div>
      {ending ? <Ending answer={ending} asksMore={asksMore} /> : null}
      {from === 'card' && problem ? <ErrorNote message={problem} /> : null}
      {isWanted ? box : null}
      <Bubbles talk={talk.filter((message) => message !== question)} officeSeenAt={officeSeenAt} />
      {isWanted ? null : box}
    </section>
  )
}
