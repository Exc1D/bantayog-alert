import { useEffect, useState } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { AlertTriangle, Phone, Siren } from 'lucide-react'
import { db } from '../../app/firebase'
import { callBack, replaceTeam } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import {
  agencyCode,
  fellThrough,
  hasSos,
  isWaitingForAnswer,
  isWorking,
  wantsBackup,
  type Incident,
  type Responder,
  type Team,
} from '../../lib/incidents'
import { ago, countdown, phoneNumber, teamStatus } from '../../lib/words'
import { Button, Dialog, DialogButtons, Tag, type Tone } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { ChooseTeam, useChoices, usePicked } from './ChooseTeam'

function tone(team: Team): Tone {
  if (fellThrough(team)) return 'warn'
  if (team.status === 'on_scene' || team.status === 'resolved') return 'good'
  return isWorking(team) ? 'info' : 'quiet'
}

/** Older accounts keep the number on the user record, which agencies cannot read. */
export function CallResponder({ responder }: { responder: Responder }) {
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
  const phone = responder.phone ?? found
  if (!phone) return <span className="self-center text-[13px] text-quiet">No phone number</span>
  return (
    <a
      href={`tel:${phone}`}
      className="tnum inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-3 text-[15px] font-semibold hover:bg-[#263043]"
    >
      <Phone size={16} aria-hidden="true" />
      <span className="sr-only">Call {responder.name}</span> {phoneNumber(phone)}
    </a>
  )
}

function ReplaceDialog({
  team,
  incident,
  name,
  onClose,
}: {
  team: Team
  incident: Pick<Incident, 'id' | 'type' | 'place'>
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
      <DialogButtons>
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

function TeamRow({
  team,
  incident,
  all,
}: {
  team: Team
  incident: Pick<Incident, 'id' | 'type' | 'place'>
  all: Team[]
}) {
  const { responder, agencies } = useLive()
  const now = useNow(1_000)
  const [asking, setAsking] = useState<'replace' | 'callBack' | null>(null)
  const [busy, run] = useAction()
  const person = responder(team.responderUid)
  const name = person?.name ?? 'Responder'
  const waiting = isWaitingForAnswer(team)
  const late = waiting && team.answerBy < now
  const close = () => {
    setAsking(null)
  }

  return (
    <li className="rounded-xl border border-line bg-base p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-bold">{name}</p>
        <span className="text-[14px] text-soft">
          {agencyCode(agencies.get(team.agencyId), team.agencyId)}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <Tag tone={late ? 'warn' : tone(team)}>
            {late ? 'No answer yet' : teamStatus(team.status)}{' '}
            {waiting && !late && <span className="tnum">{countdown(team.answerBy, now)}</span>}
          </Tag>
        </span>
      </div>
      <p className="mt-0.5 text-[13px] text-quiet">Sent {ago(team.sentAt, now)}</p>
      {hasSos(team) && (
        <p className="mt-2 flex items-center gap-2 rounded-lg bg-stop px-3 py-2 font-bold text-white">
          <Siren size={18} aria-hidden="true" /> Pressed SOS. Call now and send help.
        </p>
      )}
      {wantsBackup(team, all) && (
        <p className="mt-2 rounded-lg bg-warn/15 px-3 py-2 font-semibold text-warn">
          Asks for backup: “{team.backupReason}”
        </p>
      )}
      {waiting && !team.alertReached && (
        <p className="mt-2 flex items-center gap-2 text-[14px] font-semibold text-warn">
          <AlertTriangle size={16} aria-hidden="true" /> The alert did not reach their phone. Call
          them.
        </p>
      )}
      {team.note && <p className="mt-1 text-[14px] text-soft">“{team.note}”</p>}
      {isWorking(team) && (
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
              setAsking('callBack')
            }}
          >
            Call back
          </Button>
        </div>
      )}
      {asking === 'replace' && (
        <ReplaceDialog team={team} incident={incident} name={name} onClose={close} />
      )}
      {asking === 'callBack' && (
        <Dialog title={`Call back ${name}?`} onClose={close}>
          <p className="text-soft">
            They are told to stop. If nobody else is on this incident, it goes back to “Needs a
            team”.
          </p>
          <DialogButtons>
            <Button onClick={close}>Let them continue</Button>
            <Button
              look="stop"
              busy={busy}
              onClick={() => {
                void run(() => callBack(team.dispatchId), `${name} was called back.`).then(close)
              }}
            >
              Call back {name}
            </Button>
          </DialogButtons>
        </Dialog>
      )}
    </li>
  )
}

export function Teams({
  teams,
  incident,
}: {
  teams: Team[]
  incident: Pick<Incident, 'id' | 'type' | 'place'>
}) {
  // Someone who was replaced is history, not a team.
  const shown = teams.filter((team) => team.status !== 'superseded')
  if (shown.length === 0) return null
  const rows = [...shown.filter(isWorking), ...shown.filter((team) => !isWorking(team))]
  return (
    <section aria-label="Teams">
      <h2 className="mb-2 text-[17px] font-bold">Teams</h2>
      <ul className="space-y-2">
        {rows.map((team) => (
          <TeamRow key={team.dispatchId} team={team} incident={incident} all={teams} />
        ))}
      </ul>
    </section>
  )
}
