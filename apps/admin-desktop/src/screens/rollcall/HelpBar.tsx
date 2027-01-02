import { useEffect, useRef, useState } from 'react'
import { LifeBuoy } from 'lucide-react'
import { reachedThem } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { cryOf, type Responder } from '../../lib/incidents'
import { callingForHelp, helpKey, saidAt, saysSafe } from '../../lib/roll-call'
import { townName } from '../../lib/scope'
import { ago, namesOf } from '../../lib/words'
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

/** One of our own is hurt or trapped at home. On every page until somebody has reached them. */
export function HelpBar() {
  const { responders } = useLive()
  const { markSeen } = useOffice()
  const now = useNow()
  useTakenBack(responders)
  const [answering, setAnswering] = useState<Responder>()
  return (
    <>
      {callingForHelp(responders).map((person) => (
        <div
          key={person.uid}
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
          <button
            type="button"
            onClick={() => {
              markSeen(helpKey(person))
              setAnswering(person)
            }}
            className="min-h-11 w-full whitespace-nowrap rounded-lg bg-white px-5 font-bold text-stop sm:w-auto"
          >
            Call and answer
          </button>
        </div>
      ))}
      {answering && (
        <ReachDialog
          person={answering}
          onClose={() => {
            setAnswering(undefined)
          }}
        />
      )}
    </>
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
