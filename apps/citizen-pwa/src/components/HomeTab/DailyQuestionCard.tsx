import { useState } from 'react'
import { PawPrint } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useHaptics } from '../../lib/haptics.js'
import { readFromPhone, saveToPhone } from '../../lib/phone-store.js'
import { Bantay } from '@bantayog/shared-ui/bantay'
import { earnedGifts, localDay, nextGift, questionForDay } from './daily-questions.js'

const STORAGE_KEY = 'bantayog_daily_question'

interface Progress {
  /** The day last answered. */
  day: number
  choice: number
  /** One for each day answered. Missing a day never takes any away. */
  paws: number
}

const NOTHING_YET: Progress = { day: -1, choice: -1, paws: 0 }

function readProgress(): Progress {
  const saved = readFromPhone(STORAGE_KEY)
  if (!saved || typeof saved !== 'object') return NOTHING_YET
  const { day, choice, paws } = saved as Record<string, unknown>
  return typeof day === 'number' && typeof choice === 'number' && typeof paws === 'number'
    ? { day, choice, paws }
    : NOTHING_YET
}

export interface DailyQuestionState {
  day: number
  paws: number
  /** Null until today's question is answered. */
  choice: number | null
  answer: (choice: number) => void
}

/** Today's answer and the paw prints so far. Kept on this phone only. */
export function useDailyQuestion(now: number): DailyQuestionState {
  const [progress, setProgress] = useState(readProgress)
  const day = localDay(now)
  const answer = (choice: number) => {
    const next = { day, choice, paws: progress.paws + 1 }
    setProgress(next)
    saveToPhone(STORAGE_KEY, next)
  }
  return {
    day,
    paws: progress.paws,
    choice: progress.day === day ? progress.choice : null,
    answer,
  }
}

function GiftProgress({ paws }: { paws: number }) {
  const { t } = useLanguage()
  const upcoming = nextGift(paws)
  const justEarned = earnedGifts(paws).find((gift) => !earnedGifts(paws - 1).includes(gift))
  return (
    <div className="mt-3 flex items-start gap-2 text-sm font-semibold leading-snug">
      <PawPrint size={20} aria-hidden="true" className="shrink-0 text-[#FFD98A]" />
      <p className="m-0">
        {t(paws === 1 ? 'home.daily.pawsOne' : 'home.daily.pawsMany', { count: paws })}.{' '}
        {justEarned ? (
          <span className="text-[#FFD98A]">
            {t('home.daily.giftNew', { gift: t(`home.gift.${justEarned}`) })}{' '}
          </span>
        ) : null}
        {upcoming && !justEarned
          ? `${t('home.daily.giftLeft', {
              count: upcoming.pawsLeft,
              gift: t(`home.gift.${upcoming.gift}`),
            })}. `
          : null}
        {t('home.daily.tomorrow')}
      </p>
    </div>
  )
}

export function DailyQuestionCard({ daily }: { daily: DailyQuestionState }) {
  const { language, t } = useLanguage()
  const haptics = useHaptics()
  const { question, options, answer, why } = questionForDay(daily.day, language)
  const isAnswered = daily.choice !== null
  const isRight = daily.choice === answer

  const choose = (choice: number) => {
    daily.answer(choice)
    haptics.success()
  }

  return (
    <section
      aria-labelledby="daily-question-title"
      className="relative overflow-hidden rounded-[28px] bg-[#5B3FA8] p-5 text-white"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="daily-question-title" className="m-0 text-sm font-bold text-[#FFD98A]">
            {t('home.daily.title')}
          </h2>
          <p className="mt-1 font-display text-[1.375rem] font-bold leading-[1.2]">{question}</p>
        </div>
        <Bantay mood="happy" className="-mr-2 -mt-1 h-24 w-auto shrink-0" />
      </div>

      {isAnswered ? (
        <div role="status" className="mt-3">
          <p className="m-0 font-display text-xl font-extrabold text-[#FFD98A]">
            {t(isRight ? 'home.daily.right' : 'home.daily.wrong')} {options[answer]}.
          </p>
          <p className="mt-1 text-[0.9375rem] leading-snug">{why}</p>
          <GiftProgress paws={daily.paws} />
        </div>
      ) : (
        <div className="mt-4 grid gap-3">
          {options.map((option, index) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                choose(index)
              }}
              className="chunky min-h-12 rounded-2xl border-0 bg-white px-4 py-2 text-left text-base font-bold text-[#3B2580]"
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
