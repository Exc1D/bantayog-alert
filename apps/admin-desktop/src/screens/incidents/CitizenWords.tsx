import { dangerIn, isTapped, questionOf, type TalkMessage } from '@bantayog/shared-validators'
import { useTalk } from '../../data/useTalk'
import type { Incident } from '../../lib/incidents'
import { count } from '../../lib/words'
import { Button } from '../../ui/ui'

type Written = Pick<Incident, 'townId' | 'citizen'>

interface OfOne {
  id: string
  townId: string
  /** Only so many of the newest, with two lines each. All of them where somebody decides. */
  atMost?: number | undefined
}

/** "No" alone reads as "no help needed", also when the question was "Are you safe?". */
export const askedBefore = (messages: TalkMessage[], message: TalkMessage) =>
  isTapped(message) || message.answers !== undefined ? questionOf(messages, message) : undefined

function Said({ message, messages }: { message: TalkMessage; messages: TalkMessage[] }) {
  const question = askedBefore(messages, message)
  if (!question) return `“${message.words}”`
  const danger = dangerIn(messages, message)
  return (
    <>
      {danger && <strong className="text-alarm">{danger}. </strong>}
      {question.words} <strong>{message.words}</strong>
    </>
  )
}

/** "Hurry, please" must never hide "my child fell in the water": what is left out is counted. */
function UnreadOf({ id, townId, atMost = Infinity }: OfOne) {
  const { messages = [], unread = [] } = useTalk({ id, townId }) ?? {}
  const newest = unread.slice(-atMost)
  // "No, I am not safe", and then "please": the bar on the other pages shows only one of them.
  const worst = unread.find((one) => dangerIn(messages, one))
  const shown = worst && !newest.includes(worst) ? [worst, ...newest.slice(1)] : newest
  const before = unread.length - shown.length
  return (
    <>
      {before > 0 && (
        <span className="block font-semibold text-warn">
          {count(before, 'more message')} {shown === newest ? 'before this' : 'with this'}:
        </span>
      )}
      {shown.map((message) => (
        <span
          key={message.id}
          className={atMost === Infinity ? 'block break-words' : 'line-clamp-2 break-words'}
        >
          <Said message={message} messages={messages} />
        </span>
      ))}
    </>
  )
}

/** What the people who wrote say, and nobody here has read. It may be the worst news there is. */
export function CitizenWords({
  incident: { townId, citizen },
  atMost,
}: {
  incident: Written
  atMost?: number
}) {
  return (citizen?.from ?? []).map((id) => (
    <UnreadOf key={id} id={id} townId={townId} atMost={atMost} />
  ))
}

/** Before an incident is ended: somebody there said something that nobody has read. */
export function UnreadWords({ incident }: { incident: Written }) {
  if (!incident.citizen) return null
  return (
    <div role="status" className="mb-3 rounded-lg border border-warn bg-warn/10 px-3 py-2">
      <p className="font-semibold text-warn">The citizen wrote, and nobody has read it yet:</p>
      <CitizenWords incident={incident} />
    </div>
  )
}

/** Also when all of them were read. */
const LAST_SAID = 3

/** These say nothing without the question. One word of their own can be the worst: "Drowning!" */
const isOwnWords = (message: TalkMessage) =>
  message.from === 'citizen' && message.isSolved === undefined && !isTapped(message)

function SaidBy({ id, townId, onUse }: OfOne & { onUse?: ((words: string) => void) | undefined }) {
  const { messages = [], unread = [] } = useTalk({ id, townId }) ?? {}
  const all = messages.filter(isOwnWords)
  const shown = all.slice(-Math.max(LAST_SAID, unread.filter(isOwnWords).length))
  const before = all.length - shown.length
  return (
    <>
      {before > 0 && (
        <li className="text-[14px] text-soft">
          {count(before, 'more message')} before this, which you have read.
        </li>
      )}
      {shown.map(({ id: key, words }) => (
        <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 flex-1 basis-48 break-words text-[16px]">“{words}”</span>
          {onUse && (
            <Button
              className="px-3"
              onClick={() => {
                onUse(words)
              }}
            >
              Use these words<span className="sr-only">: {words}</span>
            </Button>
          )}
        </li>
      ))}
    </>
  )
}

/** What the citizen wrote stays in sight while it is written down for the team. */
export function WhatTheyWrote({
  incident: { id, townId, citizen },
  onUse,
}: {
  incident: Pick<Incident, 'id' | 'townId' | 'citizen'>
  onUse?: (words: string) => void
}) {
  return (
    <ul
      aria-label="What the citizen wrote"
      className="mb-4 max-h-44 space-y-2 overflow-y-auto rounded-lg border border-warn bg-warn/10 px-3 py-2 empty:hidden"
    >
      {[...new Set([id, ...(citizen?.from ?? [])])].map((one) => (
        <SaidBy key={one} id={one} townId={townId} onUse={onUse} />
      ))}
    </ul>
  )
}
