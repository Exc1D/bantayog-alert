import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Phone } from 'lucide-react'
import { useLive } from '../data/LiveData'
import { useNow } from '../data/useNow'
import { useTownContact } from '../data/useTownContact'
import {
  byDanger,
  groupOf,
  isLifeAtRisk,
  isWorking,
  problemWith,
  type Incident,
} from '../lib/incidents'
import { TOWNS } from '../lib/scope'
import { count, peopleAtRisk, placeLine, typeName } from '../lib/words'
import { Page } from '../ui/ui'

interface Town {
  id: string
  label: string
  check: number
  send: number
  moving: number
  ready: number
  risk: number
  stuck: { incident: Incident; problem: string }[]
}

function useTowns(): Town[] {
  const { incidents, teamsOn, teams, responders } = useLive()
  const now = useNow()
  return useMemo(() => {
    const out = new Set(teams.filter(isWorking).map((team) => team.responderUid))
    return TOWNS.map((town) => {
      const open = incidents.filter((incident) => incident.townId === town.id).sort(byDanger)
      const inGroup = (id: string) =>
        open.filter((incident) => groupOf(incident, teamsOn(incident.id)) === id).length
      return {
        id: town.id,
        label: town.label,
        check: inGroup('check'),
        send: inGroup('send'),
        moving: inGroup('moving'),
        risk: open.filter(isLifeAtRisk).length,
        ready: responders.filter(
          (r) =>
            r.townId === town.id && r.active && r.availability === 'available' && !out.has(r.uid),
        ).length,
        stuck: open.flatMap((incident) => {
          const problem = problemWith(incident, teamsOn(incident.id), now)
          return problem ? [{ incident, problem }] : []
        }),
      }
    }).sort(
      (a, b) =>
        b.stuck.length - a.stuck.length ||
        b.risk - a.risk ||
        b.check + b.send + b.moving - (a.check + a.send + a.moving) ||
        a.label.localeCompare(b.label),
    )
  }, [incidents, teamsOn, teams, responders, now])
}

function CallTown({ town }: { town: Town }) {
  const contact = useTownContact(town.id)
  if (!contact) return null
  const { hotline } = contact
  if (!hotline) {
    return (
      <Link to="/public?show=hotline" className="text-[14px] text-warn underline">
        No hotline saved. Add it
      </Link>
    )
  }
  return (
    <a
      href={`tel:${hotline}`}
      className="tnum inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-3 text-[15px] font-semibold hover:bg-[#263043]"
    >
      <Phone size={16} aria-hidden="true" />
      <span className="sr-only">Call {town.label}</span> {hotline}
    </a>
  )
}

function Numbers({ town }: { town: Town }) {
  const cells = [
    { label: 'To check', n: town.check },
    { label: 'Need a team', n: town.send },
    { label: 'Team working', n: town.moving },
    { label: 'Ready people', n: town.ready, low: town.ready === 0 },
  ]
  return (
    <dl className="grid flex-1 grid-cols-4 gap-2 text-center">
      {cells.map(({ label, n, low }) => (
        <div key={label} className="flex flex-col-reverse">
          <dt className="text-[13px] leading-tight text-quiet">{label}</dt>
          <dd
            className={`tnum text-[22px] font-bold leading-tight ${low ? 'text-warn' : n === 0 ? 'text-quiet' : 'text-ink'}`}
          >
            {n}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function TownRow({ town }: { town: Town }) {
  const behind = town.stuck.length > 0
  return (
    <li className={`rounded-xl border bg-panel p-4 ${behind ? 'border-warn' : 'border-line'}`}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="basis-44">
          <Link
            to={`/incidents?town=${town.id}`}
            className="text-[18px] font-bold underline decoration-line underline-offset-4 hover:decoration-info"
          >
            {town.label}
          </Link>
          <p className={`text-[14px] font-semibold ${behind ? 'text-warn' : 'text-quiet'}`}>
            {behind
              ? `${count(town.stuck.length, 'incident')} waiting too long`
              : town.check + town.send + town.moving === 0
                ? 'Nothing open'
                : 'Keeping up'}
          </p>
        </div>
        <Numbers town={town} />
        <div className="sm:w-44">
          <CallTown town={town} />
        </div>
      </div>
      {behind && (
        <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
          {town.stuck.slice(0, 3).map(({ incident, problem }) => {
            const risk = peopleAtRisk(incident.lifeSafety)
            return (
              <li key={incident.id}>
                <Link
                  to={`/incidents/${incident.id}`}
                  className="flex min-h-11 flex-wrap items-center gap-x-2 rounded-lg px-2 hover:bg-raised"
                >
                  <AlertTriangle size={16} className="text-warn" aria-hidden="true" />
                  <span className="font-semibold text-warn">{problem}</span>
                  <span>
                    {typeName(incident.type)},{' '}
                    {placeLine({ barangay: incident.barangay, town: '' })}
                  </span>
                  {risk && <span className="font-bold text-alarm">{risk}</span>}
                </Link>
              </li>
            )
          })}
          {town.stuck.length > 3 && (
            <li>
              <Link
                to={`/incidents?town=${town.id}`}
                className="inline-flex min-h-11 items-center px-2 font-semibold text-info underline"
              >
                See all {town.stuck.length}
              </Link>
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

/** The province's first question: which town needs me? */
export default function TownsScreen() {
  const towns = useTowns()
  const behind = towns.filter((town) => town.stuck.length > 0)
  return (
    <Page
      title={
        behind.length === 0
          ? 'Every town is keeping up'
          : behind.length === 1
            ? `${behind[0]?.label ?? 'One town'} needs help`
            : `${String(behind.length)} towns need help`
      }
      hint={
        behind.length === 0
          ? 'No incident is waiting too long. Open a town to see its incidents.'
          : 'Call the town, or open the incident and send someone yourself.'
      }
    >
      <ul className="space-y-3">
        {towns.map((town) => (
          <TownRow key={town.id} town={town} />
        ))}
      </ul>
    </Page>
  )
}
