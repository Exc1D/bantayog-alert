import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { UserPlus } from 'lucide-react'
import { MsisdnInvalidError, normalizeMsisdn } from '@bantayog/shared-validators'
import { addResponder, pauseAccount, removeAccount, resumeAccount, setDuty } from '../data/actions'
import { useLive } from '../data/LiveData'
import { agencyCode, isWorking, type Responder, type Team } from '../lib/incidents'
import { TOWNS, townName } from '../lib/scope'
import { teamStatus } from '../lib/words'
import { Button, Dialog, DialogButtons, Empty, Field, Page, Select, Tag } from '../ui/ui'
import { useAction } from '../ui/Notices'
import { CallResponder } from './incidents/Teams'
import { matches } from './SearchBox'

type Place = 'out' | 'ready' | 'busy' | 'off' | 'paused'

const PLACES: { id: Place; title: string; hint: string }[] = [
  { id: 'ready', title: 'Ready to go', hint: 'You can send these people now.' },
  { id: 'out', title: 'On an incident', hint: 'Already sent somewhere.' },
  { id: 'busy', title: 'Busy', hint: 'They said they cannot go right now.' },
  { id: 'off', title: 'Off duty', hint: 'Put them on duty to send them.' },
  { id: 'paused', title: 'Account paused', hint: 'They cannot sign in or be sent.' },
]

function placeOf(responder: Responder, team: Team | undefined): Place {
  if (responder.paused) return 'paused'
  if (team) return 'out'
  if (responder.availability === 'available') return 'ready'
  return responder.availability === 'busy' ? 'busy' : 'off'
}

function AccountDialog({ responder, onClose }: { responder: Responder; onClose: () => void }) {
  const [removing, setRemoving] = useState(false)
  const [busy, run] = useAction()
  const { name, uid, paused } = responder
  const act = (action: () => Promise<unknown>, done: string) => {
    void run(action, done).then((ok) => {
      if (ok) onClose()
    })
  }
  if (removing) {
    return (
      <Dialog title={`Remove ${name} for good?`} onClose={onClose}>
        <p className="text-soft">
          They are signed out and cannot come back with this account. To stop someone for a while,
          pause the account instead.
        </p>
        <DialogButtons>
          <Button onClick={onClose}>Keep {name}</Button>
          <Button
            look="stop"
            busy={busy}
            onClick={() => {
              act(() => removeAccount(uid), `${name} was removed.`)
            }}
          >
            Remove for good
          </Button>
        </DialogButtons>
      </Dialog>
    )
  }
  return (
    <Dialog title={name} onClose={onClose}>
      <div className="space-y-2">
        <Button
          className="w-full"
          busy={busy}
          onClick={() => {
            if (paused) act(() => resumeAccount(uid), `${name} can sign in again.`)
            else act(() => pauseAccount(uid), `${name} is paused.`)
          }}
        >
          {paused ? 'Turn the account back on' : 'Pause the account'}
        </Button>
        <p className="text-[14px] text-soft">
          {paused
            ? 'They start off duty.'
            : 'They are signed out until you turn the account back on.'}
        </p>
        <Button
          look="bare"
          className="w-full text-alarm"
          onClick={() => {
            setRemoving(true)
          }}
        >
          Remove for good
        </Button>
      </div>
    </Dialog>
  )
}

function Row({ responder, team }: { responder: Responder; team: Team | undefined }) {
  const { scope, agencies } = useLive()
  const [managing, setManaging] = useState(false)
  const [busy, run] = useAction()
  const place = placeOf(responder, team)
  const code = agencyCode(agencies.get(responder.agencyId), responder.agencyId)
  const onDuty = place === 'ready' || place === 'busy'
  const detail = [
    code,
    scope.level !== 'town' && responder.townId && townName(responder.townId),
    ...responder.skills,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-panel p-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-bold">{responder.name}</p>
        <p className="text-[14px] text-soft">{detail}</p>
        {place === 'ready' && !responder.canReceiveAlerts && (
          <p className="mt-0.5 text-[14px] text-warn">
            Their phone has no alerts turned on. Call them when you send them.
          </p>
        )}
      </div>
      {team && (
        <Link to={`/incidents/${team.incidentId}`} className="font-semibold text-info underline">
          {teamStatus(team.status)}
        </Link>
      )}
      <div className="flex flex-wrap gap-2">
        <CallResponder responder={responder} />
        {place !== 'out' && place !== 'paused' && (
          <Button
            busy={busy}
            onClick={() => {
              void run(
                () => setDuty(responder.uid, place !== 'ready'),
                `${responder.name} is ${place === 'ready' ? 'off duty' : 'ready to go'}.`,
              )
            }}
          >
            {place === 'ready' ? 'Take off duty' : onDuty ? 'Mark as ready' : 'Put on duty'}
          </Button>
        )}
        <Button
          look="bare"
          className="px-3"
          onClick={() => {
            setManaging(true)
          }}
        >
          Account<span className="sr-only"> of {responder.name}</span>
        </Button>
      </div>
      {managing && (
        <AccountDialog
          responder={responder}
          onClose={() => {
            setManaging(false)
          }}
        />
      )}
    </li>
  )
}

function toMobile(typed: string): string | null {
  try {
    return normalizeMsisdn(typed)
  } catch (err) {
    if (err instanceof MsisdnInvalidError) return null
    throw err
  }
}

function AddDialog({ onClose }: { onClose: () => void }) {
  const { scope, agencies } = useLive()
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [agencyId, setAgencyId] = useState(scope.level === 'agency' ? scope.agencyId : '')
  const [townId, setTownId] = useState(scope.level === 'province' ? '' : scope.townId)
  const [busy, run] = useAction()
  const phone = toMobile(mobile)
  const ready = name.trim() !== '' && phone !== null && agencyId !== '' && townId !== ''
  const choose = { value: '', label: 'Choose…' }
  return (
    <Dialog title="Add a responder" onClose={onClose}>
      <div className="space-y-4">
        <Field
          label="Full name"
          autoComplete="off"
          maxLength={100}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
          }}
        />
        <Field
          label="Mobile number"
          hint={
            mobile && !phone
              ? 'A Philippine mobile number has 11 digits, like 0917 123 4567.'
              : 'They sign in to the responder app with this number.'
          }
          type="tel"
          autoComplete="off"
          placeholder="0917 123 4567"
          value={mobile}
          onChange={(e) => {
            setMobile(e.target.value)
          }}
        />
        {scope.level !== 'agency' && (
          <Select
            label="Agency"
            value={agencyId}
            onChange={setAgencyId}
            options={[
              choose,
              ...[...agencies.values()].map((a) => ({ value: a.id, label: a.name })),
            ]}
          />
        )}
        {scope.level !== 'town' && (
          <Select
            label="Town they work in"
            value={townId}
            onChange={setTownId}
            options={[choose, ...TOWNS.map((town) => ({ value: town.id, label: town.label }))]}
          />
        )}
      </div>
      <DialogButtons>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={!ready}
          onClick={() => {
            if (!phone) return
            void run(
              () =>
                addResponder({
                  displayName: name.trim(),
                  phone,
                  agencyId,
                  municipalityId: townId,
                }),
              `${name.trim()} was added. They can sign in with ${mobile.trim()}.`,
            ).then((ok) => {
              if (ok) onClose()
            })
          }}
        >
          Add responder
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

export default function RespondersScreen() {
  const { scope, responders, teams, agencies } = useLive()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const find = params.get('find') ?? ''
  const town = params.get('town') ?? ''
  const teamOf = useMemo(
    () => new Map(teams.filter(isWorking).map((team) => [team.responderUid, team])),
    [teams],
  )
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const staff = responders.filter((responder) => responder.active || responder.paused)
  const shown = staff
    .filter((responder) => !town || responder.townId === town)
    .filter((responder) =>
      matches(
        `${responder.name} ${agencyCode(agencies.get(responder.agencyId), responder.agencyId)} ${townName(responder.townId)}`,
        find.trim(),
      ),
    )
    .sort((a, b) => a.name.localeCompare(b.name))
  const whose = {
    agency: 'Your agency’s people, in every town.',
    town: `Everyone who can be sent in ${scope.level === 'town' ? townName(scope.townId) : 'town'}.`,
    province: 'Everyone in the province.',
  }[scope.level]

  return (
    <Page
      title="Responders"
      hint={whose}
      action={
        <Button
          look="act"
          onClick={() => {
            setAdding(true)
          }}
        >
          <UserPlus size={18} aria-hidden="true" /> Add a responder
        </Button>
      }
    >
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Field
          label="Find by name or agency"
          type="search"
          value={find}
          onChange={(e) => {
            set('find', e.target.value)
          }}
        />
        {scope.level === 'province' && (
          <Select
            label="Town"
            value={town}
            onChange={(value) => {
              set('town', value)
            }}
            options={[
              { value: '', label: 'All 12 towns' },
              ...TOWNS.map(({ id, label }) => ({ value: id, label })),
            ]}
          />
        )}
      </div>
      {shown.length === 0 && (
        <Empty title={staff.length === 0 ? 'No responders yet.' : 'Nobody matches.'}>
          {staff.length === 0 && 'Add the first one to be able to send help.'}
        </Empty>
      )}
      {PLACES.map(({ id, title, hint }) => {
        const rows = shown.filter((r) => placeOf(r, teamOf.get(r.uid)) === id)
        if (rows.length === 0) return null
        return (
          <section key={id} aria-label={title} className="mb-7">
            <h2 className="mb-2 flex items-center gap-2 text-[17px] font-bold">
              {title} <Tag tone={id === 'ready' ? 'good' : 'quiet'}>{rows.length}</Tag>
              <span className="text-[14px] font-normal text-quiet">{hint}</span>
            </h2>
            <ul className="space-y-2">
              {rows.map((responder) => (
                <Row key={responder.uid} responder={responder} team={teamOf.get(responder.uid)} />
              ))}
            </ul>
          </section>
        )
      })}
      {adding && (
        <AddDialog
          onClose={() => {
            setAdding(false)
          }}
        />
      )}
    </Page>
  )
}
