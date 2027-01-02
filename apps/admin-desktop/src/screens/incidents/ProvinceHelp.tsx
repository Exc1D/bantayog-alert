import { useState, type ReactNode } from 'react'
import { PROVINCE_NEEDS, type ProvinceAsk, type ProvinceNeed } from '@bantayog/shared-validators'
import { answerTown, askProvince, confirmReal, noProvinceHelp } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { stageOf, type Incident, type Team } from '../../lib/incidents'
import { isProvinceSilent } from '../../lib/troubles'
import type { TownAnswer } from '../../services/callables'
import { ago, provinceNo } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Tick } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { isUnchecked, overForAgencies as overForProvince } from './dialogs'

interface About {
  incident: Incident
  teams: Team[]
}

const isGoingOn = ({ incident, teams }: About) =>
  !['close', 'done'].includes(stageOf(incident, teams))

const LABELS: Partial<Record<ProvinceNeed, string>> = { other: 'Something else. They call you' }
const NEEDS = Object.keys(PROVINCE_NEEDS) as ProvinceNeed[]
const labelOf = (need: ProvinceNeed) => {
  const words = PROVINCE_NEEDS[need]
  return LABELS[need] ?? words.charAt(0).toUpperCase() + words.slice(1)
}

export function AskProvinceDialog({
  incident,
  onClose,
}: {
  incident: Incident
  onClose: () => void
}) {
  const [need, setNeed] = useState<ProvinceNeed | null>(null)
  const { act, busy, isOver } = useWindow(onClose, overForProvince(incident))
  if (isOver) return null
  const open = (incident.provinceAsks ?? []).filter((ask) => stateOf(ask) !== 'cannot')
  const left = NEEDS.filter((one) => !open.some((ask) => ask.need === one))
  const isNew = isUnchecked(incident)
  return (
    <Dialog title="What do you need from the province?" onClose={onClose}>
      <p className="mb-3 text-soft">
        It rings at their desk, and you see here if they help. You stay in charge of this incident.
      </p>
      <div role="radiogroup" aria-label="What you need" className="space-y-2">
        {left.map((one) => (
          <label
            key={one}
            htmlFor={`need-${one}`}
            className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 font-semibold ${need === one ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
          >
            <Tick
              id={`need-${one}`}
              type="radio"
              name="need"
              checked={need === one}
              onChange={() => {
                setNeed(one)
              }}
            />
            {labelOf(one)}
          </label>
        ))}
      </div>
      <DialogButtons missing={need === null && 'Choose what you need.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={need === null}
          onClick={() => {
            if (!need) return
            void act(async () => {
              await confirmReal(incident)
              await askProvince(incident.id, need)
            }, 'The province is asked.')
          }}
        >
          {isNew ? 'It is real. Ask the province' : 'Ask the province'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

type Look = 'plain' | 'warn'

function Row({
  title,
  hint,
  look = 'plain',
  children,
}: {
  title: string
  hint: string
  look?: Look
  children: ReactNode
}) {
  const isWarning = look === 'warn'
  return (
    <li
      className={`rounded-xl border px-4 py-3 ${isWarning ? 'border-warn bg-warn/10' : 'border-line bg-panel'}`}
    >
      <p role="status" className={`text-[17px] font-bold ${isWarning ? 'text-warn' : ''}`}>
        {title}
      </p>
      <p className="mt-0.5 text-[15px] text-soft">{hint}</p>
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
    </li>
  )
}

type State = 'waiting' | 'helps' | 'cannot' | 'over'
const stateOf = ({ answer, withdrawnAt }: ProvinceAsk): State =>
  withdrawnAt ? 'over' : (answer ?? 'waiting')

interface RowProps {
  incident: Incident
  ask: ProvinceAsk
}

function ForProvince({ incident: { id, town }, ask }: RowProps) {
  const [busy, run] = useAction()
  const now = useNow(60_000)
  const say = (answer: TownAnswer, done: string) => () => {
    void run(() => answerTown(id, answer, ask.at), done)
  }
  const state = stateOf(ask)
  const needs = PROVINCE_NEEDS[ask.need]
  const asked = `Asked ${ago(ask.at, now)}.`
  const { title, hint } = {
    waiting: {
      title: `${town} asks for ${needs}`,
      hint: `${asked} Call them, or send somebody below. Then say here what you do.`,
    },
    helps: {
      title: `You are helping ${town}: ${needs}`,
      hint: `${asked} Tell them here if it cannot come after all.`,
    },
    cannot: {
      title: `You told ${town} that you cannot send ${needs}`,
      hint: `${asked} You can still change your answer.`,
    },
    over: {
      title: `${town} does not need ${needs} any more`,
      hint: 'You had said that you are helping. Tell whoever is going to stop.',
    },
  }[state]
  const isOpen = state === 'waiting' || state === 'over'
  return (
    <Row title={title} hint={hint} look={isOpen ? 'warn' : 'plain'}>
      {(state === 'waiting' || state === 'cannot') && (
        <Button
          look={state === 'waiting' ? 'act' : 'plain'}
          busy={busy}
          onClick={say('helps', `${town} sees that you are helping.`)}
        >
          We are helping
        </Button>
      )}
      {(state === 'waiting' || state === 'helps') && (
        <Button
          busy={busy}
          onClick={say('cannot', `${town} sees that they have to look elsewhere.`)}
        >
          We cannot help
        </Button>
      )}
      {state === 'over' && (
        <Button busy={busy} onClick={say('seen', 'Noted.')}>
          They were told to stop
        </Button>
      )}
    </Row>
  )
}

function ForTown({ incident: { id }, ask }: RowProps) {
  const [busy, run] = useAction()
  const now = useNow(60_000)
  const needs = labelOf(ask.need)
  const state = isProvinceSilent(ask, now) ? 'silent' : stateOf(ask)
  if (state === 'over') return null
  const { title, next } = {
    waiting: {
      title: `${needs}: waiting for the province`,
      next: 'Call them too if somebody is in danger.',
    },
    silent: {
      title: `${needs}: the province has not answered`,
      next: 'Call them, or look elsewhere too.',
    },
    helps: {
      title: `${needs}: the province is helping`,
      next: 'They call you, or send somebody from here.',
    },
    cannot: { title: provinceNo(ask.need), next: 'Ask an agency, or a town next to you.' },
  }[state]
  const done = {
    waiting: 'Taken back.',
    silent: 'Taken back.',
    helps: 'The province is told to stop it.',
    cannot: 'Noted.',
  }[state]
  return (
    <Row
      title={title}
      hint={`Asked ${ago(ask.at, now)}. ${next}`}
      look={state === 'cannot' || state === 'silent' ? 'warn' : 'plain'}
    >
      <Button
        busy={busy}
        onClick={() => {
          void run(() => noProvinceHelp(id, ask.at), done)
        }}
      >
        {state === 'cannot' ? 'Got it' : 'We do not need it any more'}
      </Button>
    </Row>
  )
}

/** Both offices see the same questions and the same answers, so nobody waits for nothing. */
export function ProvinceHelp({ incident, teams, onAsk }: About & { onAsk: () => void }) {
  const isProvince = useLive().scope.level === 'province'
  const asks = incident.provinceAsks ?? []
  const shown = isProvince ? asks : asks.filter((ask) => stateOf(ask) !== 'over')
  if (shown.length === 0 || !isGoingOn({ incident, teams })) return null
  const For = isProvince ? ForProvince : ForTown
  return (
    <section aria-label="Help from the province" className="space-y-2">
      <ul className="space-y-2">
        {shown.map((ask) => (
          <For key={ask.at} incident={incident} ask={ask} />
        ))}
      </ul>
      {!isProvince && <Button onClick={onAsk}>Ask the province for one more thing</Button>}
    </section>
  )
}
