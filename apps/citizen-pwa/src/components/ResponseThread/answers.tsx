import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { Check, Phone } from 'lucide-react'
import { CITIZEN_ASKS, type TalkKind, type TalkMessage } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { MESSAGES, type MessageKey } from '../../utils/translations.js'

/** One tap is a whole answer. The office gets the English words. */
const ANSWERS: Partial<Record<TalkKind, MessageKey[]>> = {
  yes_no: ['talk.yes', 'talk.no', 'talk.dontKnow'],
  how_many: ['talk.one', 'talk.few', 'talk.many', 'talk.crowd', 'talk.dontKnow'],
}
export const SOLVED: MessageKey = 'talk.solved'
export const NOT_SOLVED: MessageKey = 'talk.notSolved'
const READY_WORDS = [...Object.values(ANSWERS).flat(), SOLVED, NOT_SOLVED]

export const answersTo = ({ kind }: TalkMessage) => ANSWERS[kind] ?? []
export const english = (key: MessageKey) => MESSAGES.en[key]

/** What was sent in the office's words, back in the words of this phone. */
export function useWordsOf() {
  const { language, t } = useLanguage()
  return ({ from, words, ready }: TalkMessage): string => {
    if (ready) return CITIZEN_ASKS[ready][language === 'fil' ? 'fil' : 'en']
    const key = from === 'citizen' && READY_WORDS.find((one) => english(one) === words)
    return key ? t(key) : words
  }
}

interface AskProps {
  question: string
  answers: MessageKey[]
  isSending: boolean
  onAnswer: (key: MessageKey) => void
}

/** Longer than a tap that was meant for what stood here before, shorter than reading. */
const STEADY_MS = 600

/** A tap counts only when the button was there long enough to be read. A keyboard has no finger. */
function useSteadyTap() {
  const since = useRef(Infinity)
  useEffect(() => {
    since.current = performance.now()
  }, [])
  return ({ detail }: MouseEvent) => detail === 0 || performance.now() - since.current >= STEADY_MS
}

/** Room for the words when the letters are set large. */
const CARD = 'rounded-3xl p-5 huge:p-3'

/** The one thing to do now, in yellow. Give it the question as its key. */
export function AnswerCard({ question, answers, isSending, onAnswer }: AskProps) {
  const { t } = useLanguage()
  const isMeant = useSteadyTap()
  return (
    <div className={`${CARD} bg-[#FFC93C] text-left`}>
      <p className="m-0 whitespace-pre-wrap break-words font-display text-[1.375rem] font-extrabold leading-tight">
        {question}
      </p>
      {answers.length > 0 ? (
        <div className="mt-3 grid grid-cols-2 gap-2 huge:grid-cols-1">
          {answers.map((key) => (
            <button
              key={key}
              type="button"
              disabled={isSending}
              onClick={(event) => {
                if (isMeant(event)) onAnswer(key)
              }}
              className="min-h-[52px] rounded-2xl border-0 bg-white px-3 py-2 text-base font-bold leading-tight text-surface-900 last:odd:col-span-2 huge:last:odd:col-span-1 disabled:opacity-60"
            >
              {t(key)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function Call911() {
  const { t } = useLanguage()
  return (
    <a href="tel:911" className="btn btn--red btn--full min-h-14 no-underline huge:px-2">
      <Phone size={20} aria-hidden="true" className="huge:hidden" /> {t('fast.call911')}
    </a>
  )
}

/** They are not safe, or somebody is hurt. We promise nothing that we do not know. */
export function DangerCard() {
  const { t } = useLanguage()
  return (
    <div className={`${CARD} bg-[#FFE9E3] text-left`}>
      <p className="m-0 font-display text-[1.375rem] font-extrabold leading-tight">
        {t('talk.danger')}
      </p>
      <div className="mt-3">
        <Call911 />
      </div>
      <p className="m-0 mt-3 flex items-start gap-2 text-base font-bold leading-snug">
        <Check size={20} strokeWidth={3} aria-hidden="true" className="mt-0.5 shrink-0" />
        {t('talk.dangerSent')}
      </p>
    </div>
  )
}

/** In the place where the message will stand, so that nothing moves when it comes. */
export function MissingWords({
  hasFailed,
  isTall = false,
  onRetry,
}: {
  hasFailed: boolean
  /** As tall as a question with its answers: buttons stand below it. */
  isTall?: boolean
  onRetry: () => void
}) {
  const { t } = useLanguage()
  const frame = (children: ReactNode) => (
    <div
      role="status"
      className={`${CARD} grid content-center gap-3 bg-[#FFC93C] ${isTall ? 'min-h-[220px]' : 'min-h-36'}`}
    >
      <p className="m-0 font-display text-[1.375rem] font-extrabold leading-tight">{children}</p>
      {hasFailed ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[52px] w-full rounded-2xl border-0 bg-white text-base font-bold text-surface-900"
        >
          {t('common.tryAgain')}
        </button>
      ) : null}
    </div>
  )
  return frame(t(hasFailed ? 'talk.notLoaded' : 'talk.getting'))
}
