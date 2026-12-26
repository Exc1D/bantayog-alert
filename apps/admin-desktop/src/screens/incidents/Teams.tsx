import { useState, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { replaceTeam, stopTeam } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import {
  fellThrough,
  isWaitingForAnswer,
  isWorking,
  type Incident,
  type Team,
} from '../../lib/incidents'
import { ago, countdown, teamNow } from '../../lib/words'
import { Button, Dialog, DialogButtons, Tag, type Tone } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { CallResponder } from './CallResponder'
import { ChooseTeam, useChoices, usePicked } from './ChooseTeam'

type About = Pick<Incident, 'id' | 'type' | 'place' | 'townId'>

function tone(team: Team, late: boolean): Tone {
  if (late || fellThrough(team)) return 'warn'
  if (team.status === 'on_scene' || team.status === 'resolved') return 'good'
  return isWorking(team) ? 'info' : 'quiet'
}

function ReplaceDialog({
  team,
  incident,
  name,
  onClose,
}: {
  team: Team
  incident: About
  name: string
  onClose: () => void
}) {
  const { choices, names } = useChoices(incident)
  const [picked, pick] = usePicked(choices)
  const [busy, run] = useAction()
  const uid = picked[0]
  return (
    <Dialog title={`Send someone in place of ${name}`} onClose={onClose}>
      <ChooseTeam choices={choices} picked={picked} onPick={pick} one />
      <DialogButtons missing={!uid && choices.length > 0 && 'Choose who goes instead.'}>
        <Button onClick={onClose}>Keep {name}</Button>
        <Button
          look="act"
          busy={busy}
          disabled={!uid}
          onClick={() => {
            if (!uid) return
            void run(
              () => replaceTeam(team, uid),
              `Sent ${names([uid])} in place of ${name}.`,
            ).then((ok) => {
              if (ok) onClose()
            })
          }}
        >
          {uid ? `Send ${names([uid])}` : 'Choose someone'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function StopDialog({ team, name, onClose }: { team: Team; name: string; onClose: () => void }) {
  const [busy, run] = useAction()
  return (
    <Dialog title={`Stop ${name}?`} onClose={onClose}>
      <p className="text-soft">
        They are told to stop and go back. If nobody else is on this incident, it goes back to
        “Needs a team”.
      </p>
      <DialogButtons>
        <Button onClick={onClose}>Let them continue</Button>
        <Button
          look="stop"
          busy={busy}
          onClick={() => {
            void run(() => stopTeam(team.dispatchId), `${name} was told to stop.`).then(onClose)
          }}
        >
          Stop {name}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 flex items-center gap-2 rounded-lg bg-warn/15 px-3 py-2 font-semibold text-warn">
      <AlertTriangle size={16} className="shrink-0" aria-hidden="true" /> <span>{children}</span>
    </p>
  )
}

function TeamButtons({ team, incident, late }: { team: Team; incident: About; late: boolean }) {
  const { responder } = useLive()
  const name = useNames().team(team)
  const [asking, setAsking] = useState<'replace' | 'stop' | null>(null)
  const person = responder(team.responderUid)
  const close = () => {
    setAsking(null)
  }
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {person && <CallResponder responder={person} />}
      <Button
        look={late ? 'act' : 'plain'}
        className="px-3"
        onClick={() => {
          setAsking('replace')
        }}
      >
        Replace
      </Button>
      <Button
        className="px-3"
        onClick={() => {
          setAsking('stop')
        }}
      >
        Stop this team
      </Button>
      {asking === 'replace' && (
        <ReplaceDialog team={team} incident={incident} name={name} onClose={close} />
      )}
      {asking === 'stop' && <StopDialog team={team} name={name} onClose={close} />}
    </div>
  )
}

function TeamNow({ team, late }: { team: Team; late: boolean }) {
  const now = useNow(1_000)
  return (
    <Tag tone={tone(team, late)}>
      {teamNow(team, now)}{' '}
      {isWaitingForAnswer(team) && !late && (
        <span className="tnum">{countdown(team.answerBy, now)}</span>
      )}
    </Tag>
  )
}

function TeamWarnings({ team }: { team: Team }) {
  if (!isWorking(team)) return null
  return (
    <>
      {team.backupAt !== undefined && <Warning>Asked for backup: “{team.backupReason}”</Warning>}
      {isWaitingForAnswer(team) && !team.alertReached && (
        <Warning>The alert did not reach their phone. Call them.</Warning>
      )}
    </>
  )
}

function TeamRow({ team, incident }: { team: Team; incident: About }) {
  const names = useNames()
  const now = useNow()
  const late = isWaitingForAnswer(team) && team.answerBy < now
  return (
    <li className="rounded-xl border border-line bg-base p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-bold">{names.team(team)}</p>
        <span className="text-[14px] text-soft">{names.agency(team.agencyId)}</span>
        <span className="ml-auto">
          <TeamNow team={team} late={late} />
        </span>
      </div>
      <p className="mt-0.5 text-[13px] text-quiet">Sent {ago(team.sentAt, now)}</p>
      <TeamWarnings team={team} />
      {team.note && <p className="mt-1 text-[14px] text-soft">“{team.note}”</p>}
      {isWorking(team) && <TeamButtons team={team} incident={incident} late={late} />}
    </li>
  )
}

export function Teams({ teams, incident }: { teams: Team[]; incident: About }) {
  // Someone who was replaced is history, not a team.
  const shown = teams.filter((team) => team.status !== 'superseded')
  if (shown.length === 0) return null
  const rows = [...shown.filter(isWorking), ...shown.filter((team) => !isWorking(team))]
  return (
    <section aria-label="Teams">
      <h2 className="mb-2 text-[17px] font-bold">Teams</h2>
      <ul className="space-y-2">
        {rows.map((team) => (
          <TeamRow key={team.dispatchId} team={team} incident={incident} />
        ))}
      </ul>
    </section>
  )
}
