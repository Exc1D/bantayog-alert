import { useState } from 'react'
import { Phone } from 'lucide-react'
import { theySaid } from '../../data/actions'
import { useNow } from '../../data/useNow'
import { useReporterContact } from '../../hooks/useReporterContact'
import { isSilent, type AskedPerson } from '../../lib/asked-all'
import type { Incident } from '../../lib/incidents'
import { ago, phoneNumber } from '../../lib/words'
import type { SaidByPhone } from '../../services/callables'
import { useAction } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Getting } from '../../ui/ui'

const ANSWERS: [SaidByPhone, words: string, done: string][] = [
  ['yes', 'They still need help', 'Written down: they still need help.'],
  ['no', 'They need no help', 'Written down: they need no help.'],
  ['unknown', 'They do not know', 'Written down: they do not know.'],
  ['no_pick_up', 'Nobody picked up', 'Written down: nobody picked up.'],
]

const KNOWN: Record<AskedPerson['is'], string> = {
  ...{ yes: 'Still needs help,', no: 'Needs no help,', unknown: 'Does not know,' },
  ...{
    wrote: 'Wrote something new,',
    waiting: 'No answer yet, asked',
    called: 'Reported by phone. Asked',
  },
}

function TheirNumber({ reportId }: { reportId: string }) {
  const { value: phone, refused } = useReporterContact(reportId)
  if (refused) return null
  if (phone === undefined) return <Getting>Getting the number…</Getting>
  if (!phone) return <span>No number. Write to them instead.</span>
  return (
    <a
      href={`tel:${phone}`}
      className="tnum inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-4 font-semibold hover:bg-[#263043]"
    >
      <Phone size={18} aria-hidden="true" /> Call {phoneNumber(phone)}
    </a>
  )
}

/** The pressed one is what we know now, so a slip is put right by pressing another. */
function Person({ person, onSaid }: { person: AskedPerson; onSaid: () => void }) {
  const [busy, run] = useAction()
  const now = useNow(60_000)
  const { id, is, at, noPickUpAt } = person
  const isTried = isSilent(person) && noPickUpAt !== undefined
  return (
    <li className="py-4 first:pt-0">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <TheirNumber reportId={id} />
        <span className="text-[14px] text-soft">
          {isTried ? `Nobody picked up, ${ago(noPickUpAt, now)}` : `${KNOWN[is]} ${ago(at, now)}`}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {ANSWERS.map(([said, words, done]) => (
          <Button
            key={said}
            busy={busy}
            aria-pressed={said === (isTried ? 'no_pick_up' : is)}
            className="aria-pressed:!border-info aria-pressed:!bg-info/15"
            onClick={() => {
              void run(() => theySaid(id, said), done).then((ok) => {
                if (ok) onSaid()
              })
            }}
          >
            {words}
          </Button>
        ))}
      </div>
    </li>
  )
}

/** A call is faster than waiting for a tap. What they say is kept, so nobody calls them twice. */
export function PhoneAnswers({
  incident: { askedAll, lifeSafety },
  onClose,
}: {
  incident: Pick<Incident, 'askedAll' | 'lifeSafety'>
  onClose: () => void
}) {
  const people = askedAll?.people ?? []
  // As it was when this opened: no row may jump away under the finger.
  const [first] = useState(() => people.filter(isSilent).map(({ id }) => id))
  const isFirst = ({ id }: AskedPerson) => first.includes(id)
  const how = lifeSafety?.trapped ? 'trapped' : lifeSafety?.injured ? 'hurt' : null
  return (
    <Dialog title="Call and write down what they say" onClose={onClose}>
      {how && (
        <p className="mb-3 font-semibold text-warn">Ask first about the people who were {how}.</p>
      )}
      <ul className="divide-y divide-line">
        {[...people.filter(isFirst), ...people.filter((one) => !isFirst(one))].map((person) => (
          <Person
            key={person.id}
            person={person}
            onSaid={() => {
              if (people.length === 1) onClose()
            }}
          />
        ))}
      </ul>
      <DialogButtons>
        <Button onClick={onClose}>Close</Button>
      </DialogButtons>
    </Dialog>
  )
}
