import { Check, MessageSquareWarning, PhoneCall } from 'lucide-react'
import type { TeamNews } from '@bantayog/shared-validators'
import { markHeard, markTold } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import type { Team } from '../../lib/incidents'
import { teamsThatTold, teamsToTell } from '../../lib/troubles'
import { newsText, peopleAtRisk, rescueDetails, wordsOf } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button } from '../../ui/ui'
import { CallResponder } from './CallResponder'

function Near({ landmark }: { landmark: string | undefined }) {
  if (!landmark) return null
  return (
    <p className="text-[15px]">
      Near: <strong>{landmark}</strong>
    </p>
  )
}

function whoIsThere({ lifeSafety }: Team): string {
  const now = [peopleAtRisk(lifeSafety), ...rescueDetails(lifeSafety)].filter(Boolean).join('. ')
  return now ? `It now says: ${now}.` : 'Nobody is known to be in danger now.'
}

function OneTeam({ team, tell }: { team: Team; tell: NonNullable<Team['tell']> }) {
  const { responder } = useLive()
  const name = useNames().team(team)
  const [busy, run] = useAction()
  const person = responder(team.responderUid) ?? team.person
  const isAbout = (...news: TeamNews[]) => tell.what.some((one) => news.includes(one))
  const isWorse = isAbout('trapped', 'hurt')
  return (
    <section
      aria-label={`Tell ${name}`}
      className={`rounded-xl border-2 px-4 py-3 ${isWorse ? 'border-stop bg-stop/15' : 'border-warn bg-warn/10'}`}
    >
      <p className="flex items-center gap-2 text-[17px] font-bold">
        <PhoneCall size={20} className="shrink-0" aria-hidden="true" /> {newsText(tell.what)}
      </p>
      {isAbout('place', 'unsure', 'landmark') && <Near landmark={team.incident?.landmark} />}
      <p className="mb-3 text-[15px]">
        {isAbout('taken_out', 'people') && <strong>{whoIsThere(team)} </strong>}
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

function ToldUs({ team, toldAt }: { team: Team; toldAt: number }) {
  const { responder } = useLive()
  const name = useNames().team(team)
  const [busy, run] = useAction()
  const person = responder(team.responderUid) ?? team.person
  return (
    <section
      aria-label={`${name} told us`}
      className="rounded-xl border-2 border-warn bg-warn/10 px-4 py-3"
    >
      <p className="flex items-center gap-2 text-[17px] font-bold">
        <MessageSquareWarning size={20} className="shrink-0" aria-hidden="true" />
        <span>
          {name} told us: {wordsOf(team)}
        </span>
      </p>
      <p className="mb-3 text-[15px]">They wait for an answer. Call them.</p>
      <div className="space-y-2">
        {person && <CallResponder responder={person} big />}
        <Button
          className="w-full"
          busy={busy}
          onClick={() => {
            void run(() => markHeard(team.dispatchId, toldAt), 'Noted.')
          }}
        >
          <Check size={18} aria-hidden="true" /> We dealt with it
        </Button>
      </div>
    </section>
  )
}

/**
 * "We cannot find the place." The phone of the team says that the office knows, so
 * it stays here until somebody at the office has reacted to it.
 */
export function HearTeam({ teams }: { teams: Team[] }) {
  return teamsThatTold(teams).map((team) => (
    <ToldUs key={team.dispatchId} team={team} toldAt={team.told.at} />
  ))
}
