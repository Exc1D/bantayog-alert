import { BellRing } from 'lucide-react'
import { NEEDS_HELP, ROLL_CALLS } from '@bantayog/shared-validators'
import { ringAgain } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { askedOf, isBadAnswer, seesAll, type Asked, type One } from '../../lib/roll-call'
import { ago, clockTime, namesOf } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button, Tag } from '../../ui/ui'
import { CallResponder } from '../incidents/CallResponder'
import { DutyButton } from '../people/DutyButton'
import { useSayRang } from './AskEveryone'

/** What everybody said, above the list of people. The newest question of this office is open. */
export function Answers({ out }: { out: Set<string> }) {
  const { responders, scope, agencies } = useLive()
  const now = useNow()
  const all = askedOf(responders, out, now)
  if (all.length === 0) return null
  const isOurs = ({ call }: Asked) => seesAll(call, scope, agencies)
  const first = all.find(isOurs) ?? all[0]
  return (
    <section aria-label="What you asked everyone" className="mb-7 space-y-3">
      {all.map((asked) => (
        <AnswersTo
          key={asked.call.id}
          asked={asked}
          now={now}
          isFirst={asked === first}
          isOurs={isOurs(asked)}
        />
      ))}
    </section>
  )
}

interface CardProps {
  asked: Asked
  now: number
  isFirst: boolean
  /** Another office sees only its own people of those who were asked. */
  isOurs: boolean
}

function AnswersTo({ asked, now, isFirst, isOurs }: CardProps) {
  const { call, answers, reached, silent, out } = asked
  const { kind, words } = call
  return (
    <details open={isFirst} className="rounded-xl border border-info/60 bg-panel p-4">
      <summary className="cursor-pointer">
        <strong className="text-[17px]">{kind === 'tell' ? words : ROLL_CALLS[kind].en}</strong>{' '}
        <Headline asked={asked} gone={isOurs ? asked.gone : 0} now={now} />
      </summary>
      {kind !== 'tell' && words && <p className="mt-1 text-soft">“{words}”</p>}
      <dl className="mt-3 space-y-3">
        {answers.map(({ text, ones }) => (
          <Said key={text} text={text} ones={ones} />
        ))}
        {reached.length > 0 && <Reached ones={reached} />}
        {out.length > 0 && (
          <div>
            <dt className="font-semibold text-soft">On an incident now, use the radio</dt>
            <dd>{names(out)}</dd>
          </div>
        )}
        {silent.length > 0 && <Silent callId={call.id} ones={silent} />}
      </dl>
    </details>
  )
}

/** Without those who are gone the card would look complete. */
function Headline({ asked, gone, now }: { asked: Asked; gone: number; now: number }) {
  const { call, answers, reached, silent, out } = asked
  const said = answers.reduce((sum, { ones }) => sum + ones.length, reached.length)
  return (
    <span className="text-soft">
      {said} of {said + silent.length + out.length + gone} answered
      {gone > 0 && (
        <strong className="text-warn">
          , {gone} {gone === 1 ? 'was' : 'were'} asked something newer since
        </strong>
      )}
      . {call.office}, {clockTime(call.at)}, {ago(call.at, now)}
    </span>
  )
}

const names = (ones: One[]) => namesOf(ones.map(({ person }) => person))

/** On their way to work. Once they are there they can be sent. */
const COMING: readonly string[] = ROLL_CALLS.come.answers.slice(0, 3)

function Said({ text, ones }: { text: string; ones: One[] }) {
  const isBad = isBadAnswer(text)
  return (
    <div>
      <dt className="flex items-center gap-2 font-semibold">
        {text}{' '}
        <Tag tone={text === NEEDS_HELP ? 'alarm' : isBad ? 'warn' : 'good'}>{ones.length}</Tag>
      </dt>
      <dd>
        {isBad || COMING.includes(text) ? (
          <CallEach ones={ones} canPutOnDuty={!isBad} />
        ) : (
          names(ones)
        )}
      </dd>
    </div>
  )
}

function Reached({ ones }: { ones: One[] }) {
  return (
    <div>
      <dt className="font-semibold">Needed help, and was reached</dt>
      {ones.map(({ person, call }) => (
        <dd key={person.uid} className="flex flex-wrap items-center justify-between gap-2 py-1">
          <span>
            {person.name}, by {call.settledBy ?? 'the office'}, {clockTime(call.settledAt ?? 0)}
          </span>
          {/* Whoever needed help an hour ago may not be fit to be sent. */}
          {person.availability === 'available' && <DutyButton responder={person} />}
        </dd>
      ))}
    </div>
  )
}

/** They may be asleep, out of signal, or in trouble: a call finds out which. */
function Silent({ callId, ones }: { callId: string; ones: One[] }) {
  const sayRang = useSayRang()
  const [busy, run] = useAction()
  return (
    <div>
      <dt className="flex flex-wrap items-center gap-2 font-semibold">
        No answer yet <Tag tone="warn">{ones.length}</Tag>
        <Button
          className="ml-auto"
          busy={busy}
          onClick={() => {
            void run(async () => {
              sayRang(await ringAgain(callId))
            })
          }}
        >
          <BellRing size={18} aria-hidden="true" /> Ring them again
        </Button>
      </dt>
      <dd>
        <CallEach ones={ones} />
      </dd>
    </div>
  )
}

function CallEach({ ones, canPutOnDuty = false }: { ones: One[]; canPutOnDuty?: boolean }) {
  return (
    <ul className="mt-1 max-h-96 divide-y divide-line overflow-y-auto">
      {ones.map(({ person, call }) => (
        <li key={person.uid} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
          <span>
            {person.name}
            {call.noRing && !call.answer && (
              <span className="block text-[14px] text-warn">Their phone did not ring.</span>
            )}
          </span>
          <span className="flex flex-wrap gap-2">
            {canPutOnDuty && person.availability === 'off_duty' && (
              <DutyButton responder={person} />
            )}
            <CallResponder responder={person} />
          </span>
        </li>
      ))}
    </ul>
  )
}
