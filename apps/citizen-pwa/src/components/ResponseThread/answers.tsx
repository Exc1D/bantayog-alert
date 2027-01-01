import type { ReactNode } from 'react'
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

/** The one thing to do now, in yellow. */
export function AnswerCard({ question, answers, isSending, onAnswer }: AskProps) {
  const { t } = useLanguage()
  return (
    <div className="rounded-3xl bg-[#FFC93C] p-5 text-left">
      <p className="m-0 whitespace-pre-wrap break-words font-display text-[1.375rem] font-extrabold leading-tight">
        {question}
      </p>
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
              className="min-h-[52px] rounded-2xl border-0 bg-white px-3 py-2 text-base font-bold leading-tight text-surface-900 last:odd:col-span-2 disabled:opacity-60"
            >
              {t(key)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** They are not safe, or somebody is hurt. We promise nothing that we do not know. */
export function DangerCard() {
  const { t } = useLanguage()
  return (
    <div className="rounded-3xl bg-[#FFE9E3] p-5 text-left">
      <p className="m-0 font-display text-[1.375rem] font-extrabold leading-tight">
        {t('talk.danger')}
      </p>
      <a href="tel:911" className="btn btn--red btn--full mt-3 min-h-14 no-underline">
        <Phone size={20} aria-hidden="true" /> {t('fast.call911')}
      </a>
      <p className="m-0 mt-3 flex items-start gap-2 text-base font-bold leading-snug">
        <Check size={20} strokeWidth={3} aria-hidden="true" className="mt-0.5 shrink-0" />
        {t('talk.dangerSent')}
      </p>
    </div>
  )
}

/** In the place where the message will stand, so that nothing moves when it comes. */
export function MissingWords({ hasFailed, onRetry }: { hasFailed: boolean; onRetry: () => void }) {
  const { t } = useLanguage()
  const frame = (children: ReactNode) => (
    <div className="grid min-h-36 content-center gap-3 rounded-3xl bg-[#FFC93C] p-5">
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
