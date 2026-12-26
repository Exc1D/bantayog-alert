import { useState, type ReactNode } from 'react'
import { CheckCircle2, Copy, HandHelping, Siren, XCircle } from 'lucide-react'
import { confirmReal } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import {
  agencyCode,
  groupOf,
  problemWith,
  requestState,
  type Group,
  type Incident,
  type Team,
} from '../../lib/incidents'
import { countdown, doneStatus } from '../../lib/words'
import { Button, Tag, TextArea, Tick } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { ChooseTeam, useChoices, usePicked } from './ChooseTeam'
import { AskAgencyDialog, CloseDialog, JoinDialog, NotRealDialog, ReopenDialog } from './dialogs'
import { useSend } from './useSend'

type Asking = 'notReal' | 'join' | 'agency' | 'close' | 'reopen' | null

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label="Next step" className="rounded-2xl border-2 border-info/70 bg-panel p-4">
      <h2 className="text-[19px] font-bold">{title}</h2>
      {hint && <p className="mt-0.5 text-[15px] text-soft">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

/** Agencies that were asked, so nobody asks twice or forgets a "no". */
function AskedAgencies({ incidentId }: { incidentId: string }) {
  const { requests, agencies } = useLive()
  const now = useNow(1_000)
  const asked = requests.filter((request) => request.incidentId === incidentId)
  if (asked.length === 0) return null
  return (
    <ul className="mt-3 space-y-1.5" aria-label="Agencies asked">
      {asked.map((request) => {
        const state = requestState(request, now)
        const name = agencyCode(agencies.get(request.agencyId), request.agencyId)
        return (
          <li key={request.id} className="flex flex-wrap items-center gap-2 text-[14px]">
            <span className="font-semibold">{name}</span>
            {state === 'pending' && (
              <Tag tone="info">
                Asked, waiting <span className="tnum">{countdown(request.expiresAt, now)}</span>
              </Tag>
            )}
            {state === 'accepted' && <Tag tone="good">Said yes</Tag>}
            {state === 'declined' && <Tag tone="warn">Said no</Tag>}
            {state === 'expired' && <Tag tone="warn">Did not answer</Tag>}
            {request.declinedReason && (
              <span className="text-soft">“{request.declinedReason}”</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function PublicMapChoice({
  text,
  onText,
}: {
  text: string | null
  onText: (text: string | null) => void
}) {
  return (
    <div className="mt-3 rounded-lg border border-line p-3">
      <label
        htmlFor="show-citizens"
        className="flex min-h-6 cursor-pointer items-center gap-3 font-semibold"
      >
        <Tick
          id="show-citizens"
          type="checkbox"
          checked={text !== null}
          onChange={() => {
            onText(text === null ? '' : null)
          }}
        />
        Also show it on the citizens’ map
      </label>
      {text !== null && (
        <div className="mt-3">
          <TextArea
            label="What citizens will read"
            hint="No names, phone numbers or house numbers. This can only be added now."
            placeholder="Fire near the public market. Stay away from the area."
            maxLength={500}
            value={text}
            onChange={(e) => {
              onText(e.target.value)
            }}
          />
        </div>
      )}
    </div>
  )
}

function SendCard({
  incident,
  check,
  title,
  hint,
  onAsk,
  onSent,
  onSending,
}: {
  incident: Incident
  /** The report still has to be confirmed. */
  check: boolean
  title: string
  hint?: string
  onAsk: (asking: Asking) => void
  onSent?: () => void
  /** Confirming and sending are two steps. The card must not change between them. */
  onSending: (sending: boolean) => void
}) {
  const { choices, names } = useChoices(incident)
  const [picked, pick] = usePicked(choices)
  const [publicText, setPublicText] = useState<string | null>(null)
  const [busy, run] = useAction()
  const [going, setGoing] = useState<string | null>(null)
  const send = useSend(names)
  const blank = publicText?.trim() === ''
  const confirm = () => confirmReal(incident, publicText?.trim())
  const who = picked.length > 2 ? `${String(picked.length)} people` : names(picked)

  // The list updates while they are being sent. Only the people chosen are shown.
  if (going) {
    return (
      <Card title={`Sending ${going}…`}>
        <p role="status" className="text-soft">
          Keep this page open for a moment.
        </p>
      </Card>
    )
  }
  return (
    <>
      <Card title={title} {...(hint && { hint })}>
        <ChooseTeam choices={choices} picked={picked} onPick={pick} />
        {check && <PublicMapChoice text={publicText} onText={setPublicText} />}
        {blank && (
          <p className="mt-2 text-[14px] text-warn">Write what citizens will read, or untick it.</p>
        )}
      </Card>
      {/* Stays in view however long the page is: sending must never need a scroll. */}
      <div className="sticky bottom-0 z-10 -mx-1 bg-base px-1 py-2">
        <Button
          look="act"
          big
          className="w-full shadow-lg"
          busy={busy}
          disabled={picked.length === 0 || blank}
          onClick={() => {
            onSending(true)
            setGoing(who)
            void run(async () => {
              if (check) await confirm()
              if (await send(incident.id, picked)) onSent?.()
            }).finally(() => {
              onSending(false)
              setGoing(null)
            })
          }}
        >
          <Siren size={20} aria-hidden="true" />
          {picked.length === 0
            ? 'Choose who goes'
            : check
              ? `It is real. Send ${who}`
              : `Send ${who}`}
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          onClick={() => {
            onAsk('agency')
          }}
        >
          <HandHelping size={18} aria-hidden="true" /> Ask an agency
        </Button>
        {check ? (
          <Button
            disabled={busy || blank}
            onClick={() => {
              void run(confirm, 'Confirmed as real. It needs a team.')
            }}
          >
            <CheckCircle2 size={18} aria-hidden="true" /> It is real, send later
          </Button>
        ) : (
          <Button
            onClick={() => {
              onAsk('close')
            }}
          >
            <CheckCircle2 size={18} aria-hidden="true" /> No team needed
          </Button>
        )}
        {check && (
          <>
            <Button
              onClick={() => {
                onAsk('join')
              }}
            >
              <Copy size={18} aria-hidden="true" /> Same as another
            </Button>
            <Button
              onClick={() => {
                onAsk('notReal')
              }}
            >
              <XCircle size={18} aria-hidden="true" /> Not real
            </Button>
          </>
        )}
      </div>
      <AskedAgencies incidentId={incident.id} />
    </>
  )
}

function MovingCard({
  incident,
  problem,
  onAsk,
  onSending,
}: {
  incident: Incident
  problem: string | null
  onAsk: (asking: Asking) => void
  onSending: (sending: boolean) => void
}) {
  const [adding, setAdding] = useState(false)
  if (adding || problem) {
    return (
      <SendCard
        incident={incident}
        check={false}
        title={problem ?? 'Send another team'}
        hint={
          problem ? 'Send someone else now, or call the team below.' : 'The first team stays on it.'
        }
        onAsk={onAsk}
        onSending={onSending}
        onSent={() => {
          setAdding(false)
        }}
      />
    )
  }
  return (
    <Card title="A team is on it" hint="Nothing to do unless they need more help.">
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          onClick={() => {
            setAdding(true)
          }}
        >
          <Siren size={18} aria-hidden="true" /> Send another team
        </Button>
        <Button
          onClick={() => {
            onAsk('agency')
          }}
        >
          <HandHelping size={18} aria-hidden="true" /> Ask an agency
        </Button>
      </div>
      <AskedAgencies incidentId={incident.id} />
    </Card>
  )
}

/** The one thing to do now. Everything else on the page supports this decision. */
export function NextStep({ incident, teams }: { incident: Incident; teams: Team[] }) {
  const now = useNow()
  const [asking, setAsking] = useState<Asking>(null)
  const live = groupOf(incident, teams)
  const [held, setHeld] = useState<Group | null>(null)
  const group = held ?? live
  const hold = (sending: boolean) => {
    setHeld(sending ? live : null)
  }
  const problem = problemWith(incident, teams, now)
  const dialog = {
    incident,
    onClose: () => {
      setAsking(null)
    },
  }
  return (
    <>
      {group === 'check' && (
        <SendCard
          incident={incident}
          check
          title="Is it real? Who should go?"
          hint="Call the citizen if you are not sure."
          onAsk={setAsking}
          onSending={hold}
        />
      )}
      {group === 'send' && (
        <SendCard
          incident={incident}
          check={false}
          title={
            problem && problem !== 'No team yet'
              ? `${problem}. Send someone else`
              : 'Who should go?'
          }
          onAsk={setAsking}
          onSending={hold}
        />
      )}
      {group === 'moving' && (
        <MovingCard incident={incident} problem={problem} onAsk={setAsking} onSending={hold} />
      )}
      {group === 'close' && (
        <Card title="The team says it is finished" hint="Read their note, then close it.">
          <Button
            look="act"
            big
            className="w-full"
            onClick={() => {
              setAsking('close')
            }}
          >
            <CheckCircle2 size={20} aria-hidden="true" /> Close this incident
          </Button>
        </Card>
      )}
      {group === 'done' && (
        <Card title={doneStatus(incident.status)}>
          {incident.status === 'closed' ? (
            <Button
              onClick={() => {
                setAsking('reopen')
              }}
            >
              Open it again
            </Button>
          ) : (
            <p className="text-soft">Nothing more to do here.</p>
          )}
        </Card>
      )}
      {asking === 'notReal' && <NotRealDialog {...dialog} />}
      {asking === 'join' && <JoinDialog {...dialog} />}
      {asking === 'agency' && <AskAgencyDialog {...dialog} />}
      {asking === 'close' && <CloseDialog {...dialog} />}
      {asking === 'reopen' && <ReopenDialog {...dialog} />}
    </>
  )
}
