import { useCallback, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { UserPlus, Video } from 'lucide-react'
import { MsisdnInvalidError, normalizeMsisdn } from '@bantayog/shared-validators'
import { addResponder, pauseAccount, removeAccount, resumeAccount, setDuty } from '../data/actions'
import { useLive } from '../data/LiveData'
import { useNow } from '../data/useNow'
import { agencyCode, hasCamera, isWorking, type Responder, type Team } from '../lib/incidents'
import { isFresh } from '../lib/asks'
import { TOWNS, townName, type Scope } from '../lib/scope'
import { matches } from '../lib/find'
import { teamNow } from '../lib/words'
import { Button, Dialog, DialogButtons, Field, Page, Select, Tag } from '../ui/ui'
import { Nothing } from './Nothing'
import { useAction, useNotices } from '../ui/Notices'
import { useWindow } from '../ui/useWindow'
import { AskLine } from './incidents/AskNearby'
import { CallResponder } from './incidents/CallResponder'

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

const alreadyDone = (name: string) => ({
  gone: `${name} was already removed.`,
  isPaused: `${name} is already paused.`,
  isBack: `${name} can already sign in again.`,
})

/** What someone else did to this account since the window opened. */
function changedMeanwhile({ name, paused }: Responder, now: Responder | undefined): string | null {
  const { gone, isPaused, isBack } = alreadyDone(name)
  if (!now || !(now.active || now.paused)) return gone
  if (now.paused === paused) return null
  return now.paused ? isPaused : isBack
}

/** Only their own office knows whether they are at work. */
function useOwnDuty({ agencyId }: Responder) {
  const { scope, agencies } = useLive()
  const code = agencyCode(agencies.get(agencyId), agencyId)
  return { code, isOurs: scope.level !== 'town' || code === 'MDRRMO' }
}

/** `responder` stays as it was when this opened, so no button changes its meaning. */
function AccountDialog({ responder, onClose }: { responder: Responder; onClose: () => void }) {
  const { responders } = useLive()
  const [removing, setRemoving] = useState(false)
  const { name, uid, paused } = responder
  const { gone, isPaused, isBack } = alreadyDone(name)
  const now = responders.find((one) => one.uid === uid)
  const notices = useNotices()
  const { isOurs } = useOwnDuty(responder)
  const { act, busy, isOver } = useWindow(onClose, changedMeanwhile(responder, now))
  if (isOver) return null
  const resume = async () => {
    const isOn = await act(() => resumeAccount(uid), `${name} can sign in again.`, isBack)
    // Easily forgotten: somebody who was on duty before the pause is not now.
    if (!isOn) return
    notices.done(
      `${name} can sign in again. They are off duty.`,
      isOurs
        ? { label: 'Put on duty', run: () => setDuty(uid, true), done: `${name} is ready to go.` }
        : undefined,
    )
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
              void act(() => removeAccount(uid), `${name} was removed.`, gone)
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
            if (paused) void resume()
            else void act(() => pauseAccount(uid), `${name} is paused.`, isPaused)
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

function DutyButton({ responder, place }: { responder: Responder; place: Place }) {
  const { code, isOurs } = useOwnDuty(responder)
  const [busy, run] = useAction()
  if (place === 'out' || place === 'paused') return null
  if (!isOurs) {
    return (
      <span className="self-center px-2 text-[14px] text-quiet">
        {place === 'ready' ? `On duty, set by ${code}` : `${code} sets their duty`}
      </span>
    )
  }
  const ready = place === 'ready'
  return (
    <Button
      busy={busy}
      onClick={() => {
        void run(
          () => setDuty(responder.uid, !ready),
          `${responder.name} is ${ready ? 'off duty' : 'ready to go'}.`,
        )
      }}
    >
      {{ ready: 'Take off duty', busy: 'Mark as ready', off: 'Put on duty' }[place]}
    </Button>
  )
}

function Who({ responder, place }: { responder: Responder; place: Place }) {
  const { scope, agencies } = useLive()
  const town = scope.level === 'town' ? '' : townName(responder.townId)
  const code = agencyCode(agencies.get(responder.agencyId), responder.agencyId)
  return (
    <div className="min-w-0 flex-1 basis-56">
      <p className="font-bold">{responder.name}</p>
      <p className="text-[14px] text-soft">
        {[code, town, ...responder.skills].filter(Boolean).join(' · ')}
      </p>
      {place === 'ready' && !responder.canReceiveAlerts && (
        <p className="mt-0.5 text-[14px] text-warn">
          Their phone has no alerts turned on. Call them when you send them.
        </p>
      )}
    </div>
  )
}

function Row({
  responder,
  team,
  onManage,
}: {
  responder: Responder
  team: Team | undefined
  onManage: () => void
}) {
  const now = useNow()
  const place = placeOf(responder, team)
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-panel p-3">
      <Who responder={responder} place={place} />
      {team && (
        <Link to={`/incidents/${team.incidentId}`} className="font-semibold text-info underline">
          {teamNow(team, now)}
        </Link>
      )}
      {team && hasCamera(team) && (
        <Link
          to={`/incidents/${team.incidentId}#camera-${team.dispatchId}`}
          className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-info underline"
        >
          <Video size={18} aria-hidden="true" /> Camera on. Watch
        </Link>
      )}
      <div className="flex flex-wrap gap-2">
        <CallResponder responder={responder} />
        <DutyButton responder={responder} place={place} />
        <Button look="bare" className="px-3" onClick={onManage}>
          Account<span className="sr-only"> of {responder.name}</span>
        </Button>
      </div>
      {place === 'ready' && responder.ask && isFresh(responder.ask, now) && (
        <div className="basis-full">
          <AskLine ask={responder.ask} photos={responder.photos} />
        </div>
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

const CHOOSE = { value: '', label: 'Choose…' }

function whatIsMissing(form: { name: string; phone: string | null; agency: string; town: string }) {
  if (form.name.trim() === '') return 'Write their full name.'
  if (form.phone === null) return 'Write an 11-digit mobile number, like 0917 123 4567.'
  if (form.agency === '') return 'Choose their agency.'
  return form.town === '' ? 'Choose the town they work in.' : undefined
}

function AddDialog({ onClose }: { onClose: () => void }) {
  const { scope, agencies } = useLive()
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [agency, setAgency] = useState(scope.level === 'agency' ? scope.agencyId : '')
  const [town, setTown] = useState(scope.level === 'province' ? '' : scope.townId)
  const [busy, run] = useAction()
  const phone = toMobile(mobile)
  const missing = whatIsMissing({ name, phone, agency, town })
  const add = () => {
    if (!phone) return
    const person = { displayName: name.trim(), phone, agencyId: agency, municipalityId: town }
    void run(
      () => addResponder(person),
      `${name.trim()} was added. They can sign in with ${mobile.trim()}.`,
    ).then((ok) => {
      if (ok) onClose()
    })
  }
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
          hint="They sign in to the responder app with this number."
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
            value={agency}
            onChange={setAgency}
            options={[
              CHOOSE,
              ...[...agencies.values()].map((a) => ({ value: a.id, label: a.name })),
            ]}
          />
        )}
        {scope.level !== 'town' && (
          <Select
            label="Town they work in"
            value={town}
            onChange={setTown}
            options={[CHOOSE, ...TOWNS.map(({ id, label }) => ({ value: id, label }))]}
          />
        )}
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" busy={busy} disabled={missing !== undefined} onClick={add}>
          Add responder
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function whose(scope: Scope): string {
  if (scope.level === 'agency') return 'Your agency’s people, in every town.'
  if (scope.level === 'province') return 'Everyone in the province.'
  return `Everyone who can be sent in ${townName(scope.townId)}.`
}

export default function RespondersScreen() {
  const { scope, responders, teams, agencies } = useLive()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  // Kept here, because a row moves to another list when the account is paused.
  const [managing, setManaging] = useState<Responder | null>(null)
  const close = useCallback(() => {
    setManaging(null)
  }, [])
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

  return (
    <Page
      title="Responders"
      hint={whose(scope)}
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
      {staff.length === 0 && (
        <Nothing title="No responders yet.">Add the first one to be able to send help.</Nothing>
      )}
      {staff.length > 0 && shown.length === 0 && <Nothing title="Nobody matches." />}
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
                <Row
                  key={responder.uid}
                  responder={responder}
                  team={teamOf.get(responder.uid)}
                  onManage={() => {
                    setManaging(responder)
                  }}
                />
              ))}
            </ul>
          </section>
        )
      })}
      {managing && <AccountDialog responder={managing} onClose={close} />}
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
