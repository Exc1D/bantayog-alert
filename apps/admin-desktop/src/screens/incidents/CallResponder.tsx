import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { Phone } from 'lucide-react'
import { db } from '../../app/firebase'
import { useLive } from '../../data/LiveData'
import type { Team } from '../../lib/incidents'
import type { Trouble } from '../../lib/troubles'
import { phoneNumber } from '../../lib/words'

type Person = NonNullable<Team['person']>

/** Older accounts keep the number on the user record, which agencies cannot read. */
function usePhone(responder: Person): string | undefined {
  const { scope } = useLive()
  const [found, setFound] = useState<string>()
  const lookUp = responder.phone === undefined && scope.level !== 'agency'
  useEffect(() => {
    if (!lookUp) return
    let current = true
    getDoc(doc(db, 'users', responder.uid)).then(
      (snapshot) => {
        const phone: unknown = snapshot.data()?.phone
        if (current && typeof phone === 'string') setFound(phone)
      },
      () => undefined,
    )
    return () => {
      current = false
    }
  }, [lookUp, responder.uid])
  return responder.phone ?? found
}

/** `big` makes it the main button of a page. `named` says who, where nothing else does. */
export function CallResponder({
  responder,
  big = false,
  named = big,
}: {
  responder: Person
  big?: boolean
  named?: boolean
}) {
  const phone = usePhone(responder)
  if (!phone) return <span className="self-center text-[13px] text-quiet">No phone number</span>
  return (
    <a
      href={`tel:${phone}`}
      className={
        big
          ? 'tnum flex min-h-14 w-full items-center justify-center gap-2 rounded-lg bg-act px-4 text-center text-[17px] font-bold text-white hover:brightness-110'
          : 'tnum inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-3 text-[15px] font-semibold hover:bg-[#263043]'
      }
    >
      <Phone size={big ? 20 : 16} className="shrink-0" aria-hidden="true" />
      <span>
        <span className={named ? '' : 'sr-only'}>Call {responder.name}</span>{' '}
        <span className="whitespace-nowrap">{phoneNumber(phone)}</span>
      </span>
    </a>
  )
}

/** Someone who did not answer may still pick up the phone. */
export function CallSilent({ troubles }: { troubles: Trouble[] }) {
  const { responder } = useLive()
  const people = troubles.flatMap(({ kind, team }) => {
    const person = kind === 'silent' && team && (responder(team.responderUid) ?? team.person)
    return person ? [person] : []
  })
  if (people.length === 0) return null
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {people.map((person) => (
        <CallResponder key={person.uid} responder={person} named />
      ))}
    </div>
  )
}
