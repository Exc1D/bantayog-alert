import { useState } from 'react'
import { Phone } from 'lucide-react'
import { phoneText } from '@bantayog/shared-validators'
import { theySaid } from '../../data/actions'
import { useTalk } from '../../data/useTalk'
import { useJoined } from '../../data/useIncident'
import { useNow } from '../../data/useNow'
import { useReporterContact } from '../../hooks/useReporterContact'
import { isSilent, type AskedPerson } from '../../lib/asked-all'
import type { Incident } from '../../lib/incidents'
import { ago, peopleAtRisk } from '../../lib/words'
import type { SaidByPhone } from '../../services/callables'
import { useAction } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Getting } from '../../ui/ui'
import { CitizenWords } from './CitizenWords'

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
    not_asked: 'Not asked yet',
  },
}

function TheirNumber({ reportId, hasApp }: { reportId: string; hasApp: boolean }) {
  const { value: phone, refused } = useReporterContact(reportId)
  if (refused) return null
  if (phone === undefined) return <Getting>Getting the number…</Getting>
  if (!phone) {
    return (
      <span>No number. {hasApp ? 'Write to them instead.' : 'Ask someone nearby to look.'}</span>
    )
  }
  return (
    <a
      href={`tel:${phone}`}
      className="tnum inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-4 font-semibold hover:bg-[#263043]"
    >
      <Phone size={18} aria-hidden="true" /> Call {phoneText(phone)}
    </a>
  )
}

/** What they told us before, so that nobody is called without knowing what it is about. */
function TheirWords({ report, incident }: { report: Incident; incident: Incident }) {
  const risk = peopleAtRisk(report.ownLife)
  const hasUnread = incident.citizen?.from.includes(report.id) === true
  return (
    <div className="mb-3 space-y-0.5">
      {risk && <p className="font-bold text-alarm">{risk}</p>}
      {report.description && <p className="line-clamp-2 break-words">“{report.description}”</p>}
      {hasUnread && (
        <div className="font-semibold text-warn">
          Not read yet:{' '}
          <CitizenWords
            incident={{ townId: report.townId, citizen: { since: 0, from: [report.id] } }}
            atMost={2}
          />
        </div>
      )}
    </div>
  )
}

function saidSoFar({ is, at, noPickUpAt }: AskedPerson, now: number): string {
  const tried = noPickUpAt === undefined ? [] : [`Nobody picked up, ${ago(noPickUpAt, now)}`]
  if (is === 'not_asked') return tried[0] ?? KNOWN.not_asked
  return [`${KNOWN[is]} ${ago(at, now)}`, ...tried].join('. ')
}

interface PersonProps {
  person: AskedPerson
  report: Incident | undefined
  incident: Incident
}

/** The pressed one is what we know from a call, so a slip is put right by pressing another. */
function Person({ person, report, incident }: PersonProps) {
  const [busy, run] = useAction()
  const now = useNow(60_000)
  const { hasApp = true } = useTalk({ id: person.id, townId: incident.townId }) ?? {}
  const { id, is, byPhone, noPickUpAt } = person
  const say = (said: SaidByPhone, done: string) => () => {
    void run(() => theySaid(id, said), done)
  }
  return (
    <li className="py-4 first:pt-0">
      {report && <TheirWords report={report} incident={incident} />}
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <TheirNumber reportId={id} hasApp={hasApp} />
        <span role="status" className="text-[14px] text-soft">
          {saidSoFar(person, now)}
        </span>
        {(byPhone ?? noPickUpAt !== undefined) && (
          <Button look="bare" className="!px-1" busy={busy} onClick={say('undo', 'Taken back.')}>
            Undo
          </Button>
        )}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {ANSWERS.map(([said, words, done]) => (
          <Button
            key={said}
            busy={busy}
            aria-pressed={said === 'no_pick_up' ? noPickUpAt !== undefined : byPhone && said === is}
            className="aria-pressed:!border-info aria-pressed:!bg-info/15"
            onClick={say(said, done)}
          >
            {words}
          </Button>
        ))}
      </div>
    </li>
  )
}

const notAsked = ({ id, reportedAt: at }: Incident): AskedPerson => ({ id, at, is: 'not_asked' })

/** A call is faster than waiting for a tap. What they say is kept, so nobody calls them twice. */
export function PhoneAnswers({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const joined = useJoined(incident)
  const reports = [incident, ...joined]
  const asked = incident.askedAll?.people ?? []
  const people = [
    ...asked,
    ...reports
      .filter(({ id, isFromTeam }) => !isFromTeam && !asked.some((one) => one.id === id))
      .map(notAsked),
  ]
  const reportOf = ({ id }: AskedPerson) => reports.find((one) => one.id === id)
  // As it was when this opened: no row may jump away under the finger.
  const [answered] = useState(() => asked.filter((one) => !isSilent(one)).map(({ id }) => id))
  const isHurt = (one: AskedPerson) => Boolean(peopleAtRisk(reportOf(one)?.ownLife))
  const turnOf = (one: AskedPerson) => (isHurt(one) ? 0 : 2) + (answered.includes(one.id) ? 1 : 0)
  const { lifeSafety } = incident
  const how = lifeSafety?.trapped ? 'trapped' : lifeSafety?.injured ? 'hurt' : null
  return (
    <Dialog title="Call and write down what they say" onClose={onClose}>
      {how && (
        <p className="mb-3 font-semibold text-warn">Ask first about the people who were {how}.</p>
      )}
      <ul className="divide-y divide-line">
        {people
          .sort((a, b) => turnOf(a) - turnOf(b) || a.id.localeCompare(b.id))
          .map((person) => (
            <Person key={person.id} person={person} report={reportOf(person)} incident={incident} />
          ))}
      </ul>
      <DialogButtons>
        <Button onClick={onClose}>Done</Button>
      </DialogButtons>
    </Dialog>
  )
}
