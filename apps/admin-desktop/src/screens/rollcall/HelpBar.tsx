import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LifeBuoy } from 'lucide-react'
import { reachedThem } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { cryOf, type Responder } from '../../lib/incidents'
import { callingForHelp, helpKey, saidAt, saysSafe } from '../../lib/roll-call'
import { townName } from '../../lib/scope'
import { ago, count, namesOf } from '../../lib/words'
import { useNotices } from '../../ui/Notices'
import { Button, Dialog } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { CallResponder } from '../incidents/CallResponder'
import { useOffice } from '../office'

const takenBack = (who: string) => `${who}: “I am safe now.” They took back their call for help.`

/** They took it back themselves. Somebody may be on the way to them, so it must be seen. */
function useTakenBack(responders: Responder[]) {
  const { heard } = useNotices()
  const before = useRef<string[]>([])
  useEffect(() => {
    const now = callingForHelp(responders).map(({ uid }) => uid)
    const safe = responders.filter(
      (one) => before.current.includes(one.uid) && !now.includes(one.uid) && saysSafe(one),
    )
    before.current = now
    if (safe.length > 0) heard(takenBack(namesOf(safe)))
  }, [responders, heard])
}

/** What they said it to. */
function asked(person: Responder): string {
  const { office, kind } = cryOf(person) ?? {}
  const who = office ?? 'An office'
  return kind === 'safe' ? `${who} asked if they are safe.` : `${who} asked everyone.`
}

/**
 * Our own who are hurt or trapped at home. On every page until somebody has reached them.
 * After an earthquake there are many, and the bar must leave room for the incidents.
 */
export function HelpBar() {
  const { responders } = useLive()
  const { markSeen } = useOffice()
  useTakenBack(responders)
  const [answering, setAnswering] = useState<Responder>()
  const [isListed, setIsListed] = useState(false)
  const inNeed = callingForHelp(responders)
  const [first, ...more] = inNeed
  const answer = (person: Responder) => {
    markSeen(helpKey(person))
    setAnswering(person)
  }
  const list = () => {
    inNeed.forEach((person) => {
      markSeen(helpKey(person))
    })
    setIsListed(true)
  }
  return (
    <>
      {first && (
        <Bar person={first} onAnswer={answer}>
          {more.length > 0 && (
            <button
              type="button"
              onClick={list}
              className="min-h-11 flex-1 whitespace-nowrap rounded-lg border-2 border-white px-4 font-bold"
            >
              {more.length} more
            </button>
          )}
        </Bar>
      )}
      {answering ? (
        <ReachDialog
          person={answering}
          onClose={() => {
            setAnswering(undefined)
          }}
        />
      ) : (
        isListed && (
          <ListDialog
            inNeed={inNeed}
            onAnswer={answer}
            onClose={() => {
              setIsListed(false)
            }}
          />
        )
      )}
    </>
  )
}

interface BarProps {
  person: Responder
  onAnswer: (person: Responder) => void
  children: ReactNode
}

function Bar({ person, onAnswer, children }: BarProps) {
  const now = useNow()
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-stop px-4 py-3 text-white"
    >
      <LifeBuoy size={24} className="shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-56 text-[17px] font-bold">
        {person.name} needs help.{' '}
        <span className="font-medium">
          {asked(person)} {townName(person.townId)}, {ago(saidAt(person), now)}.
        </span>
      </p>
      <div className="flex w-full gap-2 sm:w-auto">
        {children}
        <button
          type="button"
          onClick={() => {
            onAnswer(person)
          }}
          className="min-h-11 flex-[2] whitespace-nowrap rounded-lg bg-white px-5 font-bold text-stop"
        >
          Call and answer
        </button>
      </div>
    </div>
  )
}

/** Who waits longest is first. */
function ListDialog({
  inNeed,
  onAnswer,
  onClose,
}: {
  inNeed: Responder[]
  onAnswer: (person: Responder) => void
  onClose: () => void
}) {
  const now = useNow()
  const title = `${count(inNeed.length, 'person needs', 'people need')} help`
  return (
    <Dialog title={title} onClose={onClose}>
      <ul className="divide-y divide-line">
        {inNeed.map((person) => (
          <li key={person.uid} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
            <p className="min-w-0 flex-1 basis-40">
              <strong className="block">{person.name}</strong>
              <span className="text-[14px] text-soft">
                {townName(person.townId)}, {ago(saidAt(person), now)}
              </span>
            </p>
            <Button
              onClick={() => {
                onAnswer(person)
              }}
            >
              Call and answer<span className="sr-only"> {person.name}</span>
            </Button>
          </li>
        ))}
      </ul>
      <Button look="bare" className="mt-2 w-full" onClick={onClose}>
        Close
      </Button>
    </Dialog>
  )
}

function ReachDialog({ person, onClose }: { person: Responder; onClose: () => void }) {
  const { responders } = useLive()
  const { uid, name } = person
  const isSafe = responders.some((one) => one.uid === uid && !cryOf(one) && saysSafe(one))
  const already = isSafe ? takenBack(name) : `Somebody has reached ${name}.`
  const isOpen = callingForHelp(responders).some((one) => one.uid === uid)
  const { act, busy, isOver } = useWindow(onClose, isOpen ? null : already)
  if (isOver) return null
  return (
    <Dialog title={`${name} needs help`} onClose={onClose}>
      <p className="mb-4 text-soft">
        Call them and ask where they are. This stays on every page until somebody has reached them.
      </p>
      <div className="space-y-2">
        <CallResponder responder={person} big />
        <Button
          className="w-full"
          busy={busy}
          onClick={() => {
            void act(() => reachedThem(uid), already, already)
          }}
        >
          We reached them. Help is taken care of
        </Button>
        <Button look="bare" className="w-full" onClick={onClose}>
          Not yet
        </Button>
      </div>
    </Dialog>
  )
}
