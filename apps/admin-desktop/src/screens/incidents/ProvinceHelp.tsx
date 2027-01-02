import { useState, type ReactNode } from 'react'
import { PROVINCE_NEEDS, type ProvinceAsk, type ProvinceNeed } from '@bantayog/shared-validators'
import { answerTown, askProvince } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { stageOf, type Incident, type Team } from '../../lib/incidents'
import { unansweredAsk } from '../../lib/troubles'
import { ago, provinceNo } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Tick } from '../../ui/ui'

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
  const [busy, run] = useAction()
  return (
    <Dialog title="What do you need from the province?" onClose={onClose}>
      <p className="mb-3 text-soft">
        It rings at their desk, and you see here if they help. You stay in charge of this incident.
      </p>
      <div role="radiogroup" aria-label="What you need" className="space-y-2">
        {NEEDS.map((one) => (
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
            void run(() => askProvince(incident.id, need), 'The province is asked.').then((ok) => {
              if (ok) onClose()
            })
          }}
        >
          Ask the province
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function Box({
  title,
  hint,
  isWarning = false,
  children,
}: {
  title: string
  hint: string
  isWarning?: boolean
  children: ReactNode
}) {
  return (
    <section
      aria-label="Help from the province"
      className={`rounded-xl border px-4 py-3 ${isWarning ? 'border-warn bg-warn/10' : 'border-line bg-panel'}`}
    >
      <p role="status" className={`text-[17px] font-bold ${isWarning ? 'text-warn' : ''}`}>
        {title}
      </p>
      <p className="mt-0.5 text-[15px] text-soft">{hint}</p>
      <div className="mt-3 flex flex-wrap gap-2">{children}</div>
    </section>
  )
}

interface BoxProps {
  incident: Incident
  ask: ProvinceAsk
  isWaiting: boolean
}

function ForProvince({ incident: { id, town }, ask, isWaiting }: BoxProps) {
  const [busy, run] = useAction()
  const now = useNow(60_000)
  const say = (answer: 'helps' | 'cannot', done: string) => () => {
    void run(() => answerTown(id, answer, ask.at), done)
  }
  // Whoever was sent after the question is an answer too.
  const state = isWaiting ? 'waiting' : (ask.answer ?? 'helps')
  const needs = PROVINCE_NEEDS[ask.need]
  const title = {
    waiting: `${town} asks for ${needs}`,
    helps: `You are helping ${town}`,
    cannot: `You told ${town} that you cannot help`,
  }[state]
  const next = isWaiting
    ? 'Call them, or send somebody below.'
    : 'You can still change your answer.'
  return (
    <Box
      title={title}
      hint={`${isWaiting ? 'Asked' : `They asked for ${needs},`} ${ago(ask.at, now)}. ${next}`}
      isWarning={isWaiting}
    >
      {state !== 'helps' && (
        <Button
          look={isWaiting ? 'act' : 'plain'}
          busy={busy}
          onClick={say('helps', `${town} sees that you are helping.`)}
        >
          We are helping
        </Button>
      )}
      {state !== 'cannot' && (
        <Button
          busy={busy}
          onClick={say('cannot', `${town} sees that they have to look elsewhere.`)}
        >
          We cannot help
        </Button>
      )}
    </Box>
  )
}

function ForTown({ incident: { id }, ask, isWaiting, onAsk }: BoxProps & { onAsk: () => void }) {
  const [busy, run] = useAction()
  const now = useNow(60_000)
  const isNo = ask.answer === 'cannot'
  const asked = `You asked for ${PROVINCE_NEEDS[ask.need]}, ${ago(ask.at, now)}.`
  const title = isNo
    ? provinceNo(ask.need)
    : isWaiting
      ? 'Waiting for the province to answer'
      : 'The province is helping'
  const next = isNo
    ? 'Ask an agency, or a town next to you.'
    : isWaiting
      ? 'Call them too if somebody is in danger.'
      : 'They call you, or send somebody from here.'
  return (
    <Box title={title} hint={`${asked} ${next}`} isWarning={isNo}>
      <Button onClick={onAsk}>Ask for something else</Button>
      <Button
        busy={busy}
        onClick={() => {
          void run(
            () => askProvince(id, null),
            isNo ? 'Noted.' : 'The province sees that you do not need it any more.',
          )
        }}
      >
        {isNo ? 'Got it' : 'We do not need it any more'}
      </Button>
    </Box>
  )
}

/** Both offices see the same question and the same answer, so nobody waits for nothing. */
export function ProvinceHelp({ incident, teams, onAsk }: About & { onAsk: () => void }) {
  const { scope } = useLive()
  const { provinceAsk: ask } = incident
  if (!ask || !isGoingOn({ incident, teams })) return null
  const isWaiting = unansweredAsk(incident, teams) !== undefined
  const props = { incident, ask, isWaiting }
  return scope.level === 'province' ? (
    <ForProvince {...props} />
  ) : (
    <ForTown {...props} onAsk={onAsk} />
  )
}
