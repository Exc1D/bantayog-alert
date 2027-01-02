import { useCallback, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BellRing, UserPlus, Video } from 'lucide-react'
import { addResponder, pauseAccount, removeAccount, resumeAccount, setDuty } from '../data/actions'
import { useLive } from '../data/LiveData'
import { useNames } from '../data/useLook'
import { useNow } from '../data/useNow'
import {
  agencyCode,
  cryOf,
  hasCamera,
  isWorking,
  type Responder,
  type Team,
} from '../lib/incidents'
import { isFresh } from '../lib/asks'
import { TOWNS, townName, type Scope } from '../lib/scope'
import { matches } from '../lib/find'
import { SKILL } from '../lib/skills'
import { teamNow, teamSentence } from '../lib/words'
import { Button, Field, Page, Select, Tag } from '../ui/ui'
import { Nothing } from './Nothing'
import { AskLine } from './incidents/AskNearby'
import { CallResponder } from './incidents/CallResponder'
import { AccountDialog } from './people/AccountDialog'
import { AddDialog } from './people/AddDialog'
import { DutyButton, useOwnDuty } from './people/DutyButton'
import { Answers } from './rollcall/Answers'
import { AskEveryone } from './rollcall/AskEveryone'

type Place = 'help' | 'out' | 'ready' | 'busy' | 'off' | 'paused'

const PLACES: { id: Place; title: string; hint: string }[] = [
  { id: 'help', title: 'Needs help', hint: 'Call them now. They cannot be sent.' },
  { id: 'ready', title: 'Ready to go', hint: 'You can send these people now.' },
  { id: 'out', title: 'On an incident', hint: 'Already sent somewhere.' },
  { id: 'busy', title: 'Busy', hint: 'They said they cannot go right now.' },
  { id: 'off', title: 'Off duty', hint: 'Put them on duty to send them.' },
  { id: 'paused', title: 'Account paused', hint: 'They cannot sign in or be sent.' },
]

const TONES: Partial<Record<Place, 'good' | 'alarm'>> = { ready: 'good', help: 'alarm' }

function placeOf(responder: Responder, team: Team | undefined): Place {
  if (responder.paused) return 'paused'
  if (cryOf(responder)) return 'help'
  if (team) return 'out'
  if (responder.availability === 'available') return 'ready'
  return responder.availability === 'busy' ? 'busy' : 'off'
}

/** Only the province moves people to another town, and an agency keeps its own. */
function asks({ level }: Scope) {
  return { agency: level !== 'agency', town: level === 'province' }
}

function ManageResponder({
  responder,
  team,
  onClose,
}: {
  responder: Responder
  /** What they are doing now, if anything. */
  team: Team | undefined
  onClose: () => void
}) {
  const names = useNames()
  const { scope, responders } = useLive()
  const { isOurs } = useOwnDuty(responder)
  const { uid, name } = responder
  return (
    <AccountDialog
      account={responder}
      now={responders.find((one) => one.uid === uid)}
      job={team && { incidentId: team.incidentId, says: teamSentence(team, names) }}
      ask={asks(scope)}
      control={{
        pause: pauseAccount,
        resume: resumeAccount,
        remove: removeAccount,
        // Easily forgotten: somebody who was on duty before the pause is not now.
        afterResume: {
          text: `${name} can sign in again. They are off duty.`,
          ...(isOurs && {
            next: {
              label: 'Put on duty',
              run: () => setDuty(uid, true),
              done: `${name} is ready to go.`,
            },
          }),
        },
      }}
      onClose={onClose}
    />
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
        {[code, town, ...responder.skills.map((skill) => SKILL[skill].short)]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {responder.isNew && (place === 'off' || place === 'ready') && (
        <p className="mt-0.5 text-[14px] text-warn">
          Has not used the app yet.{place === 'ready' && ' Call them when you send them.'}
        </p>
      )}
      {place === 'ready' && !responder.isNew && !responder.canReceiveAlerts && (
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
        {['ready', 'busy', 'off'].includes(place) && <DutyButton responder={responder} />}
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

function AddResponder({ onClose }: { onClose: () => void }) {
  const { scope } = useLive()
  const agencyId = scope.level === 'agency' ? scope.agencyId : ''
  const townId = scope.level === 'province' ? '' : scope.townId
  const isLost = scope.level === 'agency' && !townId
  return (
    <AddDialog
      title="Add a responder"
      button="Add responder"
      start={{ agencyId, townId, skills: [] }}
      ask={asks(scope)}
      missing={isLost ? 'Your account has no town. Ask the province to add them.' : undefined}
      add={({ agencyId: agency = '', municipalityId = '', ...person }) =>
        addResponder({ ...person, agencyId: agency, municipalityId })
      }
      onClose={onClose}
    />
  )
}

/** `out`: on an incident. `town`: the only one that the page shows, if it shows one. */
function TopButtons({ out, town }: { out: Set<string>; town: string }) {
  const [adding, setAdding] = useState(false)
  const [asking, setAsking] = useState(false)
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            setAsking(true)
          }}
        >
          <BellRing size={18} aria-hidden="true" /> Ask everyone
        </Button>
        <Button
          look="act"
          onClick={() => {
            setAdding(true)
          }}
        >
          <UserPlus size={18} aria-hidden="true" /> Add a responder
        </Button>
      </div>
      {asking && (
        <AskEveryone
          out={out}
          town={town}
          onClose={() => {
            setAsking(false)
          }}
        />
      )}
      {adding && (
        <AddResponder
          onClose={() => {
            setAdding(false)
          }}
        />
      )}
    </>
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
  const out = useMemo(() => new Set(teamOf.keys()), [teamOf])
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
        `${responder.name} ${agencyCode(agencies.get(responder.agencyId), responder.agencyId)} ${townName(responder.townId)} ${responder.skills.map((skill) => SKILL[skill].short).join(' ')}`,
        find.trim(),
      ),
    )
    .sort((a, b) => a.name.localeCompare(b.name))

  return (
    <Page title="Responders" hint={whose(scope)} action={<TopButtons out={out} town={town} />}>
      <Answers out={out} />
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <Field
          label="Find by name, agency or skill"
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
              {title} <Tag tone={TONES[id] ?? 'quiet'}>{rows.length}</Tag>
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
      {managing && (
        <ManageResponder responder={managing} team={teamOf.get(managing.uid)} onClose={close} />
      )}
    </Page>
  )
}
