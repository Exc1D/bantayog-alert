import { useCallback, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AlertTriangle, Siren } from 'lucide-react'
import { answerSos } from '../data/actions'
import { useLive } from '../data/LiveData'
import { useNames, useTroubled } from '../data/useLook'
import { useNow } from '../data/useNow'
import type { Team } from '../lib/incidents'
import { ago, count, headline, placeLine, typeName } from '../lib/words'
import { Button, Dialog } from '../ui/ui'
import { useWindow } from '../ui/useWindow'
import { useOffice } from './office'
import { CitizenWords } from './incidents/CitizenWords'
import { CallResponder } from './incidents/CallResponder'

/** The two bars above every page: an SOS, and an incident that is stuck. */

/** What they told the office after they pressed. Both times are from their phone. */
const saidSince = ({ says, sosAt = 0, sosPressedAt = sosAt }: Team) =>
  says && says.at >= sosPressedAt ? says.text : undefined

/** Why this window has nothing left to answer, or null while it has. */
function overWhy(sos: Team[], team: Team, name: string, already: string): string | null {
  const open = sos.find(({ dispatchId }) => dispatchId === team.dispatchId)
  if (!open) return already
  return open.sosAt === team.sosAt ? null : `${name} pressed SOS again. Call them now.`
}

function AnswerDialog({ team, name, onClose }: { team: Team; name: string; onClose: () => void }) {
  const { responder, sos } = useLive()
  const already = `The SOS of ${name} was already answered.`
  const over = overWhy(sos, team, name, already)
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
  const since = saidSince(team)
  const person = responder(team.sosByUid ?? team.responderUid)
  const answer = (outcome: 'safe' | 'help_there') => {
    void act(() => answerSos(team, outcome), `The SOS of ${name} is answered.`, already)
  }
  return (
    <Dialog title={`Is ${name} safe?`} onClose={onClose}>
      <p className="mb-4 text-soft">
        Call them, or ask by radio. The SOS stays on every screen until you answer here.
      </p>
      {since && (
        <p className="mb-4 text-[17px]">
          Since then they told you: <strong>“{since}”</strong> Call them to be sure.
        </p>
      )}
      <div className="space-y-2">
        {person && <CallResponder responder={person} big />}
        <Button
          className="w-full"
          busy={busy}
          onClick={() => {
            answer('safe')
          }}
        >
          I reached them. They are safe
        </Button>
        <Button
          className="w-full"
          busy={busy}
          onClick={() => {
            answer('help_there')
          }}
        >
          Help is with them
        </Button>
        <Button look="bare" className="w-full" onClick={onClose}>
          Not yet
        </Button>
      </div>
    </Dialog>
  )
}

/** Stays until someone says the responder is safe, whatever became of the team. */
export function SosBar() {
  const { sos, incidents } = useLive()
  const names = useNames()
  const now = useNow()
  const { seeSos } = useOffice()
  const [answering, setAnswering] = useState<Team>()
  const close = useCallback(() => {
    setAnswering(undefined)
  }, [])
  const nameOf = (team: Team) =>
    names.team({ ...team, responderUid: team.sosByUid ?? team.responderUid })
  return (
    <>
      {sos.map((team) => {
        const since = saidSince(team)
        const about = team.incident ?? incidents.find(({ id }) => id === team.incidentId)
        return (
          <div
            key={team.dispatchId}
            role="alert"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-stop px-4 py-3 text-white"
          >
            <Siren size={24} className="shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1 basis-56 text-[17px] font-bold">
              SOS: {nameOf(team)} is in danger.{' '}
              <span className="font-medium">
                {about && `${typeName(about.type)}, ${placeLine(about)}. `}
                Pressed {ago(team.sosAt ?? 0, now)}.{since && ` They told you: “${since}”`}
              </span>
            </p>
            <div className="flex w-full gap-2 sm:w-auto">
              <Link
                to={`/incidents/${team.incidentId}`}
                // Also when that incident is on the screen already.
                onClick={() => {
                  seeSos([team])
                }}
                className="grid min-h-11 flex-1 place-items-center rounded-lg border-2 border-white px-4 font-bold"
              >
                Open
              </Link>
              <button
                type="button"
                onClick={() => {
                  seeSos([team])
                  setAnswering(team)
                }}
                className="min-h-11 flex-[2] whitespace-nowrap rounded-lg bg-white px-5 font-bold text-stop"
              >
                Call and answer
              </button>
            </div>
          </div>
        )
      })}
      {answering && <AnswerDialog team={answering} name={nameOf(answering)} onClose={close} />}
    </>
  )
}

type Troubled = ReturnType<typeof useTroubled>[number]

function BarLine({ about, children }: { about: Troubled; children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-center gap-3 border-b border-warn bg-warn/15 px-4 py-2 text-[15px]"
    >
      <AlertTriangle size={20} className="shrink-0 text-warn" aria-hidden="true" />
      <p className="min-w-0 flex-1">{children}</p>
      <Link
        to={`/incidents/${about.id}`}
        className="grid min-h-11 shrink-0 place-items-center rounded-lg bg-warn px-5 font-bold text-black"
      >
        Open
      </Link>
    </div>
  )
}

const Where = ({ incident }: Pick<Troubled, 'incident'>) => (
  <>
    {typeName(incident.type)}, {placeLine(incident)}
  </>
)

/** Whoever wrote last. An older problem at the top must not keep their words out of sight. */
const newestWords = (all: Troubled[]) =>
  all
    .filter(({ written }) => written !== undefined)
    .sort((a, b) => (b.written?.citizen?.since ?? 0) - (a.written?.citizen?.since ?? 0))[0]

/** The worst incident that is waiting for a decision, and the newest words, from any page. */
export function TroubleBar() {
  const now = useNow()
  const names = useNames()
  const { pathname } = useLocation()
  // An SOS has its own bar, and the open page already says what is wrong with it.
  const others = useTroubled(now).filter(
    ({ id, troubles }) => troubles[0]?.kind !== 'sos' && pathname !== `/incidents/${id}`,
  )
  const [worst] = others
  if (!worst) return null
  const wrote = newestWords(others)
  const left = others.length - (wrote && wrote !== worst ? 2 : 1)
  return (
    <>
      <BarLine about={worst}>
        <strong className="text-warn">{headline(worst.troubles, names)}.</strong>{' '}
        <Where incident={worst.incident} />
        {worst.written && <CitizenWords incident={worst.written} atMost={1} />}
        {left > 0 && <span className="text-soft"> And {count(left, 'other')} to act on.</span>}
      </BarLine>
      {wrote?.written && wrote !== worst && (
        <BarLine about={wrote}>
          <strong className="text-warn">A citizen wrote.</strong>{' '}
          <Where incident={wrote.incident} />
          <CitizenWords incident={wrote.written} atMost={1} />
        </BarLine>
      )}
    </>
  )
}
