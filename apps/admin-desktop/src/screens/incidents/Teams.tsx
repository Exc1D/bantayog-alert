import { useCallback, useState, type ReactNode } from 'react'
import { AlertTriangle, Eye } from 'lucide-react'
import type { ReadyAsk } from '@bantayog/shared-validators'
import { replaceTeam, stopTeam } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import {
  fellThrough,
  isLate,
  isWaitingForAnswer,
  isWorking,
  type Incident,
  type Team,
} from '../../lib/incidents'
import { ago, countdown, isGoingAgain, teamNow } from '../../lib/words'
import { Button, Dialog, DialogButtons, Tag, type Tone } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { AskDialog, AskLine } from './AskTeam'
import { CallResponder } from './CallResponder'
import { ChooseTeam, useChoices } from './ChooseTeam'
import { SentUnsure, type Going } from './SentUnsure'
import { TeamPhotos } from './TeamPhotos'
import { usePicked } from './usePicked'

type About = Pick<Incident, 'id' | 'type' | 'place' | 'doubt' | 'townId'>

function tone(team: Team, late: boolean): Tone {
  if (late || fellThrough(team) || team.wentSilent) return 'warn'
  if (isGoingAgain(team)) return 'info'
  if (team.status === 'on_scene' || team.status === 'resolved') return 'good'
  return isWorking(team) ? 'info' : 'quiet'
}

interface AboutTeam {
  team: Team
  incident: About
  name: string
  /** What to say when they are no longer on this job, so nobody has to decide about them. */
  over: string | null
  onClose: () => void
}

function ReplaceDialog({ team, incident, name, over, onClose }: AboutTeam) {
  const { choices, located, names } = useChoices(incident)
  const { picked, pick, paused } = usePicked(choices, located)
  const { act, busy, isOver } = useWindow(onClose, over)
  const [going, setGoing] = useState<Going | null>(null)
  const { stale } = useLive()
  const uid = picked[0]
  const title = `Send someone in place of ${name}`
  if (isOver) return null
  // The list updates while the change is made, so it is not shown any more.
  if (busy && going) {
    return (
      <Dialog title={title} onClose={onClose}>
        {stale ? (
          <SentUnsure {...going} />
        ) : (
          <p role="status" className="py-4 text-[17px] font-semibold">
            Sending {going.who}…
          </p>
        )}
      </Dialog>
    )
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <ChooseTeam choices={choices} located={located} picked={picked} onPick={pick} one />
      <DialogButtons missing={!uid && choices.length > 0 && 'Choose who goes instead.'}>
        <Button onClick={onClose}>Keep {name}</Button>
        <Button
          look="act"
          paused={paused}
          disabled={!uid}
          onClick={() => {
            if (!uid) return
            const next = names([uid])
            setGoing({ uids: [uid], who: next })
            void act(() => replaceTeam(team, uid), `Sent ${next} in place of ${name}.`)
          }}
        >
          {uid ? `Send ${names([uid])}` : 'Choose someone'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function StopDialog({ team, name, over, onClose }: AboutTeam) {
  const { act, busy, isOver } = useWindow(onClose, over)
  if (isOver) return null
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
            void act(() => stopTeam(team.dispatchId), `${name} was told to stop.`)
          }}
        >
          Stop {name}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

const READY: ReadyAsk[] = ['photo', 'road', 'water', 'people']

const AskWindow = ({ team, name, over, onClose }: AboutTeam) => (
  <AskDialog
    {...{ name, over, onClose, ready: READY, last: team.ask }}
    to={{ dispatchId: team.dispatchId }}
  />
)

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 flex items-center gap-2 rounded-lg bg-warn/15 px-3 py-2 font-semibold text-warn">
      <AlertTriangle size={16} className="shrink-0" aria-hidden="true" /> <span>{children}</span>
    </p>
  )
}

interface RowProps {
  team: Team
  onAsk: () => void
  onReplace: () => void
  onStop: () => void
}

function TeamButtons({ team, onAsk, onReplace, onStop, late }: RowProps & { late: boolean }) {
  const { responder } = useLive()
  const person = responder(team.responderUid) ?? team.person
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {person && <CallResponder responder={person} />}
      {/* Whoever has not said yes has one question to answer already. */}
      {!isWaitingForAnswer(team) && (
        <Button className="px-3" onClick={onAsk}>
          <Eye size={18} aria-hidden="true" /> Ask
        </Button>
      )}
      <Button look={late ? 'act' : 'plain'} className="px-3" onClick={onReplace}>
        Replace
      </Button>
      <Button className="px-3" onClick={onStop}>
        Stop this team
      </Button>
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

function TeamRow({ team, next, ...buttons }: RowProps & { next: string | undefined }) {
  const names = useNames()
  const now = useNow()
  const late = isLate(team, now)
  return (
    <li className="rounded-xl border border-line bg-base p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-bold">{names.team(team)}</p>
        <span className="text-[14px] text-soft">{names.agency(team.agencyId)}</span>
        <span className="ml-auto">
          <TeamNow team={team} late={late} />
        </span>
      </div>
      <p className="mt-0.5 text-[13px] text-quiet">
        Sent {ago(team.sentAt, now)}
        {next && `. Replaced by ${next}`}
      </p>
      <TeamWarnings team={team} />
      {team.says && (
        <p className="mt-1 text-[15px]">
          They told you: “{team.says.text}”{' '}
          <span className="text-[13px] text-quiet">{ago(team.says.at, now)}</span>
        </p>
      )}
      {team.ask && <AskLine ask={team.ask} photos={team.photos} />}
      <TeamPhotos photos={team.photos} name={names.team(team)} />
      {team.sawNewsAt !== undefined && (
        <p className="mt-1 text-[14px] text-soft">
          Saw the change in their app {ago(team.sawNewsAt, now)}
        </p>
      )}
      {team.note && <p className="mt-1 text-[14px] text-soft">“{team.note}”</p>}
      {isWorking(team) && <TeamButtons team={team} {...buttons} late={late} />}
    </li>
  )
}

interface Asking {
  Window: typeof ReplaceDialog | typeof StopDialog | typeof AskWindow
  team: Team
  name: string
}

export function Teams({ teams, incident }: { teams: Team[]; incident: About }) {
  const names = useNames()
  // Kept here, because the buttons leave the row as soon as the team is off the job.
  const [asking, setAsking] = useState<Asking | null>(null)
  const close = useCallback(() => {
    setAsking(null)
  }, [])
  const ask = (Window: Asking['Window'], team: Team) => () => {
    setAsking({ Window, team, name: names.team(team) })
  }
  if (teams.length === 0) return null
  // Everyone who was ever sent stays, so it is always clear who was asked.
  const nextOf = ({ replacedBy }: Team) =>
    replacedBy &&
    names.team(teams.find((one) => one.responderUid === replacedBy.responderUid) ?? replacedBy)
  const overNow = () => {
    const now = teams.find(({ dispatchId }) => dispatchId === asking?.team.dispatchId)
    if (!asking || !now || isWorking(now)) return null
    const next = nextOf(now)
    return next
      ? `${next} is going in place of ${asking.name}.`
      : `${asking.name} is no longer on this job.`
  }
  const rows = [...teams.filter(isWorking), ...teams.filter((team) => !isWorking(team))]
  return (
    <section aria-label="Teams">
      <h2 className="mb-2 text-[17px] font-bold">Teams</h2>
      <ul className="space-y-2">
        {rows.map((team) => (
          <TeamRow
            key={team.dispatchId}
            team={team}
            next={nextOf(team)}
            onAsk={ask(AskWindow, team)}
            onReplace={ask(ReplaceDialog, team)}
            onStop={ask(StopDialog, team)}
          />
        ))}
      </ul>
      {asking && (
        <asking.Window
          team={asking.team}
          name={asking.name}
          incident={incident}
          over={overNow()}
          onClose={close}
        />
      )}
    </section>
  )
}
