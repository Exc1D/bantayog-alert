import { Check, PhoneCall } from 'lucide-react'
import { markTold } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import type { Team } from '../../lib/incidents'
import { teamsToTell } from '../../lib/troubles'
import { newsText, peopleAtRisk, rescueDetails } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button } from '../../ui/ui'
import { CallResponder } from './CallResponder'

function OneTeam({ team, tell }: { team: Team; tell: NonNullable<Team['tell']> }) {
  const { responder } = useLive()
  const name = useNames().team(team)
  const [busy, run] = useAction()
  const person = responder(team.responderUid) ?? team.person
  const isWorse = tell.what.includes('trapped') || tell.what.includes('hurt')
  const landmark = team.incident?.landmark
  const isAboutPlace = tell.what.some((one) => ['place', 'unsure', 'landmark'].includes(one))
  const isAboutPeople = tell.what.includes('taken_out') || tell.what.includes('people')
  const now = [peopleAtRisk(team.lifeSafety), ...rescueDetails(team.lifeSafety)]
    .filter(Boolean)
    .join('. ')
  return (
    <section
      aria-label={`Tell ${name}`}
      className={`rounded-xl border-2 px-4 py-3 ${isWorse ? 'border-stop bg-stop/15' : 'border-warn bg-warn/10'}`}
    >
      <p className="flex items-center gap-2 text-[17px] font-bold">
        <PhoneCall size={20} className="shrink-0" aria-hidden="true" /> {newsText(tell.what)}
      </p>
      {isAboutPlace && landmark && (
        <p className="text-[15px]">
          Near: <strong>{landmark}</strong>
        </p>
      )}
      <p className="mb-3 text-[15px]">
        {isAboutPeople && (
          <strong>{now ? `It now says: ${now}. ` : 'Nobody is known to be in danger now. '}</strong>
        )}
        Call {name} and tell them. Their app shows it too, but they may not be looking.
      </p>
      <div className="space-y-2">
        {person && <CallResponder responder={person} big />}
        <Button
          className="w-full"
          busy={busy}
          onClick={() => {
            void run(() => markTold(team.dispatchId, tell.at), `Noted. ${name} knows.`)
          }}
        >
          <Check size={18} aria-hidden="true" /> They know
        </Button>
      </div>
    </section>
  )
}

/**
 * Something changed while a team was on its way: people are trapped after all,
 * or the pin was wrong. Stays until someone says that the team knows.
 */
export function TellTeam({ teams }: { teams: Team[] }) {
  const now = useNow()
  return teamsToTell(teams, now).map((team) => (
    <OneTeam key={team.dispatchId} team={team} tell={team.tell} />
  ))
}
