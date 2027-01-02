import { Fragment, useState } from 'react'
import { Check, CheckCheck } from 'lucide-react'
import type { TalkMessage } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useWordsOf } from './answers.js'

const TIME = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' })
const DAY = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric' })
/** Older ones wait behind a button. */
const SHOWN = 3

interface BubbleProps {
  isMine: boolean
  at: number
  words: string
  /** "Daet MDRRMO". Older messages do not say it. */
  office?: string | undefined
  /** Only under the newest of their own. */
  isRead?: boolean | undefined
}

function Bubble({ isMine, at, words, office, isRead }: BubbleProps) {
  const { t } = useLanguage()
  const Mark = isRead ? CheckCheck : Check
  return (
    <li
      className={`max-w-[88%] rounded-3xl px-4 py-3 ${
        isMine ? 'justify-self-end bg-brand-100' : 'justify-self-start bg-surface-100'
      }`}
    >
      <p className="m-0 text-sm font-bold text-surface-700">
        {isMine ? t('talk.you') : (office ?? t('talk.office'))}{' '}
        <time dateTime={new Date(at).toISOString()} className="font-medium">
          {TIME.format(at)}
        </time>
      </p>
      <p className="m-0 mt-0.5 whitespace-pre-wrap break-words text-base leading-snug">{words}</p>
      {isRead === undefined ? null : (
        <p className="m-0 mt-1 flex items-center gap-1 text-sm text-surface-700">
          <Mark aria-hidden="true" className="h-[1.2em] w-[1.2em] shrink-0 text-brand-600" />
          {t(isRead ? 'talk.read' : 'talk.notRead')}
        </p>
      )}
    </li>
  )
}

/** What was written, oldest first, with each day said once. */
export function Bubbles({ talk, officeSeenAt }: { talk: TalkMessage[]; officeSeenAt: number }) {
  const { t } = useLanguage()
  const wordsOf = useWordsOf()
  const [showsAll, setShowsAll] = useState(false)
  const hidden = showsAll ? 0 : Math.max(0, talk.length - SHOWN)
  const shown = talk.slice(hidden)
  const lastMine = talk.filter(({ from }) => from === 'citizen').pop()
  return (
    <>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => {
            setShowsAll(true)
          }}
          className="min-h-11 w-full border-0 bg-transparent text-base font-bold text-brand-600"
        >
          {hidden === 1 ? t('talk.earlierOne') : t('talk.earlier', { count: hidden })}
        </button>
      ) : null}
      <ol
        aria-live="polite"
        aria-labelledby="talk-heading"
        className="m-0 grid list-none grid-cols-1 gap-2 p-0 empty:hidden"
      >
        {shown.map((message, index) => {
          const day = DAY.format(message.at)
          const before = shown[index - 1]
          const isMine = message.from === 'citizen'
          return (
            <Fragment key={message.id}>
              {before && DAY.format(before.at) === day ? null : (
                <li className="justify-self-center text-sm font-bold text-surface-700">{day}</li>
              )}
              {message.isSolved === undefined ? null : (
                <Bubble isMine={false} at={message.at} words={t('talk.solvedAsk')} />
              )}
              <Bubble
                {...{ isMine, at: message.at, words: wordsOf(message), office: message.office }}
                isRead={message === lastMine ? message.at <= officeSeenAt : undefined}
              />
            </Fragment>
          )
        })}
      </ol>
    </>
  )
}
