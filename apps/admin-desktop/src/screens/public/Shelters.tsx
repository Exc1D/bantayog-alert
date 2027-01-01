import { useCallback, useState } from 'react'
import { MapPin, Plus } from 'lucide-react'
import { MAX_LANDMARK, MAX_SHELTER_NOTE } from '@bantayog/shared-validators'
import type { Shelter, ShelterInput, ShelterState } from '@bantayog/shared-validators'
import { changeTownHelp } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useMyTowns } from '../../data/useMyTowns'
import { useNow } from '../../data/useNow'
import { useTownInfo } from '../../data/useTownInfo'
import { BARANGAYS_BY_MUNICIPALITY } from '../../lib/declare-alert-options'
import type { Place } from '../../lib/incidents'
import { townName } from '../../lib/scope'
import { ago } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import {
  Button,
  Dialog,
  DialogButtons,
  Empty,
  Field,
  Getting,
  Select,
  Tag,
  TickRow,
  type Tone,
} from '../../ui/ui'
import { usePaused } from '../../ui/usePaused'
import { PickPlace } from '../incidents/PickPlace'
import { useEntry } from './useEntry'

const STATE: Record<ShelterState, { label: string; tone: Tone; meaning: string }> = {
  open: { label: 'Open now', tone: 'good', meaning: 'People can go there.' },
  full: { label: 'Full', tone: 'warn', meaning: 'People are told to go to another one.' },
  ready: { label: 'Not open', tone: 'quiet', meaning: 'People see that it opens when needed.' },
}
const STATES: ShelterState[] = ['ready', 'open', 'full']

const DONE: Record<ShelterState, string> = {
  open: 'everybody sees that it is open.',
  full: 'everybody sees that it is full.',
  ready: 'everybody sees that it is not open.',
}

interface Next {
  to: ShelterState
  label: string
}

/** What an office presses next, in the middle of a storm. */
const NEXT: Record<ShelterState, Next[]> = {
  ready: [{ to: 'open', label: 'Open it' }],
  open: [
    { to: 'full', label: 'It is full' },
    { to: 'ready', label: 'Close it' },
  ],
  full: [
    { to: 'open', label: 'There is room again' },
    { to: 'ready', label: 'Close it' },
  ],
}

/** After a night, phones say "was open": somebody has to say again that it still is. */
const ASK_AGAIN_MS = 6 * 3_600_000
const STILL: Next = { to: 'open', label: 'It is still open' }

/** Nobody may press the button of another place because the list has just moved. */
function useSameOrder(shelters: Shelter[]): Shelter[] {
  const [order, setOrder] = useState(() => shelters.map(({ id }) => id))
  const added = shelters.map(({ id }) => id).filter((id) => !order.includes(id))
  if (added.length > 0) setOrder([...order, ...added])
  return [...shelters].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
}

/** People on the road would find no open door in the whole town. */
function LastOpenDialog({
  shelter,
  townId,
  to,
  onYes,
  onClose,
}: {
  shelter: Shelter
  townId: string
  to: ShelterState
  onYes: () => void
  onClose: () => void
}) {
  return (
    <Dialog
      title={`${shelter.name} is the only open place in ${townName(townId)}`}
      onClose={onClose}
    >
      <p className="text-soft">
        After this, no place in {townName(townId)} is open. People who have to leave their home are
        told to call the office. Open another place first, if you can.
      </p>
      <DialogButtons>
        <Button onClick={onClose}>Keep it open</Button>
        <Button look="stop" onClick={onYes}>
          {to === 'full' ? 'Yes, it is full' : 'Yes, close it'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

const inputOf = ({ id: _, updatedAt: __, ...input }: Shelter): ShelterInput => input

interface Draft extends Omit<ShelterInput, 'location'> {
  isOnMap: boolean
  place: Place | undefined
}

const draftOf = (shelter: Shelter | undefined): Draft => ({
  ...{ name: '', state: 'ready' },
  ...shelter,
  isOnMap: shelter?.location !== undefined,
  place: shelter?.location,
})

function toInput({ name, state, barangay, landmark, note, isOnMap, place }: Draft): ShelterInput {
  return {
    ...{ name: name.trim(), state },
    ...(barangay && { barangay }),
    ...(landmark?.trim() && { landmark: landmark.trim() }),
    ...(note?.trim() && { note: note.trim() }),
    ...(isOnMap && place && { location: { lat: place.lat, lng: place.lng } }),
  }
}

/** People who have to leave their home must be able to find it. */
function whatIsMissing({ name, barangay, landmark, isOnMap, place }: Draft): string | undefined {
  if (name.trim() === '') return 'Write its name.'
  if (isOnMap && !place) return 'Move the map until the pin stands on the place.'
  return !barangay && !landmark?.trim() && !isOnMap
    ? 'Say where: the barangay, what is near it, or on the map.'
    : undefined
}

function Fields({
  draft,
  townId,
  start,
  set,
}: {
  draft: Draft
  townId: string
  start: Place | undefined
  set: (change: Partial<Draft>) => void
}) {
  const barangays = BARANGAYS_BY_MUNICIPALITY[townId] ?? []
  return (
    <div className="space-y-4">
      <Field
        label="Name"
        placeholder="Daet Elementary School"
        autoComplete="off"
        maxLength={80}
        value={draft.name}
        onChange={(e) => {
          set({ name: e.target.value })
        }}
      />
      <div>
        <Select
          label="Is it open?"
          value={draft.state}
          onChange={(value) => {
            set({ state: STATES.find((state) => state === value) ?? 'ready' })
          }}
          options={STATES.map((state) => ({ value: state, label: STATE[state].label }))}
        />
        <p className="mt-1 text-[13px] text-quiet">{STATE[draft.state].meaning}</p>
      </div>
      <Select
        label="Barangay"
        value={draft.barangay ?? ''}
        onChange={(barangay) => {
          set({ barangay })
        }}
        options={[
          { value: '', label: 'Choose…' },
          ...barangays.map((name) => ({ value: name, label: name })),
        ]}
      />
      <Field
        label="What is near it?"
        placeholder="Beside the plaza"
        autoComplete="off"
        maxLength={MAX_LANDMARK}
        value={draft.landmark ?? ''}
        onChange={(e) => {
          set({ landmark: e.target.value })
        }}
      />
      <Field
        label="What must people know?"
        placeholder="Bring blankets. Pets are welcome."
        autoComplete="off"
        maxLength={MAX_SHELTER_NOTE}
        value={draft.note ?? ''}
        onChange={(e) => {
          set({ note: e.target.value })
        }}
      />
      <TickRow
        label="Show the way on the map"
        checked={draft.isOnMap}
        onChange={() => {
          set({ isOnMap: !draft.isOnMap, place: draft.isOnMap ? undefined : start })
        }}
      />
      {draft.isOnMap && (
        <PickPlace
          townId={townId}
          start={start}
          place={draft.place}
          onMove={(place) => {
            set({ place })
          }}
        />
      )}
    </div>
  )
}

interface EditingProps {
  townId: string
  shelters: Shelter[]
  /** Undefined for a new one. */
  editing: Shelter | undefined
  onClose: () => void
}

function ShelterDialog({ townId, shelters, editing, onClose }: EditingProps) {
  const [draft, setDraft] = useState(() => draftOf(editing))
  const [isLeaving, setIsLeaving] = useState(false)
  const { save, busy, isOver } = useEntry({ townId, entries: shelters, editing, onClose })
  const missing = whatIsMissing(draft)
  if (isOver) return null
  return (
    <Dialog
      title={editing ? `Change ${editing.name}` : `Add a place to go in ${townName(townId)}`}
      onClose={onClose}
    >
      <Fields
        draft={draft}
        townId={townId}
        start={editing?.location}
        set={(change) => {
          setDraft({ ...draft, ...change })
        }}
      />
      <DialogButtons missing={missing}>
        {editing && (
          <Button
            look={isLeaving ? 'stop' : 'bare'}
            busy={busy}
            className="sm:mr-auto"
            onClick={() => {
              if (isLeaving) {
                void save({ list: 'shelters', entry: null }, 'Nobody sees it any more.')
              } else setIsLeaving(true)
            }}
          >
            {isLeaving ? 'Yes, take it off the list' : 'Take it off the list'}
          </Button>
        )}
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== undefined}
          onClick={() => {
            const entry = toInput(draft)
            void save({ list: 'shelters', entry }, 'Saved. Everybody sees it now.')
          }}
        >
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function ShelterRow({
  shelter,
  townId,
  isLastOpen,
  onEdit,
}: {
  shelter: Shelter
  townId: string
  isLastOpen: boolean
  onEdit: () => void
}) {
  const now = useNow(60_000)
  const [busy, run] = useAction()
  const { name, state, barangay, landmark, note, location, updatedAt } = shelter
  const isOld = state === 'open' && now - updatedAt > ASK_AGAIN_MS
  // The same place on the screen may just have become another button.
  const [paused, accept] = usePaused(isOld ? 'old' : state)
  const [asking, setAsking] = useState<ShelterState>()
  const close = useCallback(() => {
    setAsking(undefined)
  }, [])
  const change = (to: ShelterState) => {
    if (to !== state) accept(to)
    const entry = { ...inputOf(shelter), state: to }
    void run(
      () => changeTownHelp(townId, { list: 'shelters', entry }, shelter),
      `${name}: ${DONE[to]}`,
    )
  }
  return (
    <li className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[17px] font-bold">{name}</p>
        <Tag tone={STATE[state].tone}>{STATE[state].label}</Tag>
      </div>
      <p className="mt-0.5 text-soft">{[barangay, landmark].filter(Boolean).join(', ')}</p>
      {note && <p className="mt-1">{note}</p>}
      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[14px] text-quiet">
        <span>Last changed {ago(updatedAt, now)}</span>
        {location ? (
          <span className="inline-flex items-center gap-1">
            <MapPin size={14} aria-hidden="true" /> On the map
          </span>
        ) : (
          <span className="text-warn">Not on the map</span>
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[...(isOld ? [STILL] : []), ...NEXT[state]].map(({ to, label }, i) => (
          <Button
            key={to}
            look={(state === 'ready' || isOld) && i === 0 ? 'act' : 'plain'}
            busy={busy}
            paused={paused}
            aria-label={`${label}: ${name}`}
            onClick={() => {
              if (isLastOpen && to !== 'open') setAsking(to)
              else change(to)
            }}
          >
            {label}
          </Button>
        ))}
        <Button look="bare" aria-label={`Change ${name}`} onClick={onEdit}>
          Change
        </Button>
      </div>
      {asking && isLastOpen && (
        <LastOpenDialog
          {...{ shelter, townId, to: asking, onClose: close }}
          onYes={() => {
            close()
            change(asking)
          }}
        />
      )}
    </li>
  )
}

function NoShelters() {
  const { scope } = useLive()
  if (scope.level === 'province') {
    return <p className="text-[14px] text-warn">None added. People there see no place to go.</p>
  }
  return (
    <Empty title="No place to go is listed.">
      Add your schools, gyms and halls now, as “Not open”. In a storm you then open one with a
      single press.
    </Empty>
  )
}

function ShelterList({
  shelters,
  townId,
  onEdit,
}: {
  shelters: Shelter[]
  townId: string
  onEdit: (shelter: Shelter) => void
}) {
  const sorted = useSameOrder(shelters)
  const open = shelters.filter(({ state }) => state === 'open')
  if (shelters.length === 0) return <NoShelters />
  return (
    <ul className="space-y-3">
      {sorted.map((shelter) => (
        <ShelterRow
          isLastOpen={open.length === 1 && open[0] === shelter}
          key={shelter.id}
          shelter={shelter}
          townId={townId}
          onEdit={() => {
            onEdit(shelter)
          }}
        />
      ))}
    </ul>
  )
}

function TownShelters({ townId }: { townId: string }) {
  const { scope } = useLive()
  const info = useTownInfo(townId)
  const [editing, setEditing] = useState<Shelter | 'new'>()
  const close = useCallback(() => {
    setEditing(undefined)
  }, [])
  const town = townName(townId)
  const isProvince = scope.level === 'province'
  return (
    <section aria-label={`Where to go in ${town}`} className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {isProvince && <h2 className="text-[17px] font-bold">{town}</h2>}
        <Button
          look={isProvince ? 'plain' : 'act'}
          disabled={!info}
          onClick={() => {
            setEditing('new')
          }}
        >
          <Plus size={18} aria-hidden="true" /> Add a place
          <span className="sr-only"> in {town}</span>
        </Button>
      </div>
      {info ? (
        <ShelterList shelters={info.shelters} townId={townId} onEdit={setEditing} />
      ) : (
        <Getting>Getting the places in {town}…</Getting>
      )}
      {editing && info && (
        <ShelterDialog
          townId={townId}
          shelters={info.shelters}
          editing={editing === 'new' ? undefined : editing}
          onClose={close}
        />
      )}
    </section>
  )
}

/** Evacuation centers. Citizens and responders see every change at once. */
export function Shelters() {
  const towns = useMyTowns()
  return (
    <>
      <p className="mb-3 text-soft">
        Evacuation centers. Citizens and responders see in their app which ones are open, and the
        way there.
      </p>
      {towns.map((townId) => (
        <TownShelters key={townId} townId={townId} />
      ))}
    </>
  )
}
