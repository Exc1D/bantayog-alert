import { doc, getDoc } from 'firebase/firestore'
import { Phone } from 'lucide-react'
import { phoneText } from '@bantayog/shared-validators'
import { db } from '../../app/firebase'
import { useLive } from '../../data/LiveData'
import { useRead, type Read } from '../../data/useRead'
import type { Team } from '../../lib/incidents'
import type { Trouble } from '../../lib/troubles'
import { Getting } from '../../ui/ui'

type Person = NonNullable<Team['person']>

/** Older accounts keep the number on the user record, which agencies cannot read. */
function usePhone({ phone, uid }: Person): Read<string | null> {
  const { scope } = useLive()
  const lookUp = phone === undefined && scope.level !== 'agency'
  const read = useRead(lookUp ? `users/${uid}` : null, async () => {
    const found: unknown = (await getDoc(doc(db, 'users', uid))).data()?.phone
    return typeof found === 'string' ? found : null
  })
  return lookUp ? read : { ...read, value: phone ?? null }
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
  const { value: phone, refused } = usePhone(responder)
  if (phone === undefined && !refused) return <Getting>Getting the number…</Getting>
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
        <span className="whitespace-nowrap">{phoneText(phone)}</span>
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
