import { useState } from 'react'
import { Ban, Plus } from 'lucide-react'
import {
  isOldRoadWord,
  kmBetween,
  MAX_ROAD_NOTE,
  type ClosedRoad,
  type ClosedRoadInput,
  type RoadState,
} from '@bantayog/shared-validators'
import { changeTownHelp } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { useMyTowns } from '../../data/useMyTowns'
import { useNow } from '../../data/useNow'
import { useTownInfo } from '../../data/useTownInfo'
import type { Place } from '../../lib/incidents'
import { ROAD_STATE } from '../../lib/roads'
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
  type Tone,
} from '../../ui/ui'
import { usePaused } from '../../ui/usePaused'
import { PickPlace } from '../incidents/PickPlace'
import { useEditing, useEntry } from './useEntry'

const TONE: Record<RoadState, Tone> = { closed: 'alarm', trucks: 'warn' }
const OTHER: Record<RoadState, { to: RoadState; label: string }> = {
  closed: { to: 'trucks', label: 'Trucks get through' },
  trucks: { to: 'closed', label: 'Nobody gets through' },
}
/** Two marks for one bridge, and only one of them would be taken away later. */
const SAME_KM = 0.15

interface Draft extends Omit<ClosedRoadInput, 'location'> {
  place: Place | undefined
}

function whatIsMissing({ name, place }: Draft): string | undefined {
  if (name.trim() === '') return 'Write which road or bridge.'
  return place ? undefined : 'Move the map until the pin stands on the closed part.'
}

function draftOf(
  editing: ClosedRoad | undefined,
  start: Place | undefined,
  isGuess: boolean,
  name: string,
): Draft {
  if (!editing) return { name, state: 'closed', note: '', place: isGuess ? undefined : start }
  const { state, note = '', location } = editing
  return { name: editing.name, state, note, place: location }
}

function entryOf({ name, state, note }: Draft, { lat, lng }: Place): ClosedRoadInput {
  return {
    ...{ name: name.trim(), state, location: { lat, lng } },
    ...(note?.trim() && { note: note.trim() }),
  }
}

function RoadFields({ draft, set }: { draft: Draft; set: (change: Partial<Draft>) => void }) {
  return (
    <>
      <Field
        label="Which road or bridge?"
        placeholder="Bagasbas bridge"
        autoComplete="off"
        maxLength={80}
        value={draft.name}
        onChange={(e) => {
          set({ name: e.target.value })
        }}
      />
      <Select
        label="Who gets through?"
        value={draft.state}
        onChange={(value) => {
          set({ state: value === 'trucks' ? 'trucks' : 'closed' })
        }}
        options={[
          { value: 'closed', label: 'Nobody' },
          { value: 'trucks', label: 'Only trucks' },
        ]}
      />
      <Field
        label="Why, and until when?"
        placeholder="Fallen tree. Open again tonight, we hope."
        autoComplete="off"
        maxLength={MAX_ROAD_NOTE}
        value={draft.note}
        onChange={(e) => {
          set({ note: e.target.value })
        }}
      />
    </>
  )
}

/** Closes a road, or changes what is said about one. */
export function RoadDialog({
  townId,
  roads,
  editing,
  start,
  isGuess = false,
  name = '',
  about,
  leave = 'Go back',
  onClose,
}: {
  townId: string
  roads: ClosedRoad[]
  /** Undefined for a new one. */
  editing?: ClosedRoad | undefined
  /** Where somebody told of it. */
  start?: Place | undefined
  /** The map opens there, but nobody said that the closed part is there. */
  isGuess?: boolean
  /** What it is called, when somebody wrote that already. */
  name?: string
  /** Where the pin stands, and why. */
  about?: string | undefined
  /** What the button says that closes it. */
  leave?: string
  onClose: () => void
}) {
  const [draft, setDraft] = useState(() => draftOf(editing, start, isGuess, name))
  const { save, busy, isOver } = useEntry({ townId, entries: roads, editing, onClose })
  const { place } = draft
  const missing = whatIsMissing(draft)
  const same =
    place &&
    roads.find((road) => road.id !== editing?.id && kmBetween(road.location, place) < SAME_KM)
  const set = (change: Partial<Draft>) => {
    setDraft({ ...draft, ...change })
  }
  if (isOver) return null
  return (
    <Dialog
      title={editing ? `Change ${editing.name}` : `Close a road in ${townName(townId)}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        {about && <p className="text-soft">{about}</p>}
        <PickPlace
          {...{ townId, place }}
          start={editing?.location ?? start}
          onMove={(moved) => {
            set({ place: moved })
          }}
        />
        {same && (
          <p className="font-semibold text-warn">
            {same.name} is already marked here. Change that one, if it is the same.
          </p>
        )}
        <RoadFields {...{ draft, set }} />
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>{leave}</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== undefined}
          onClick={() => {
            if (!place) return
            void save(
              { list: 'roads', entry: entryOf(draft, place) },
              'Saved. Citizens and responders see it now.',
            )
          }}
        >
          {editing ? 'Save' : 'Close this road'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** The mark leaves every phone, and people drive there again. */
function OpenAgain({ road, townId, busy }: { road: ClosedRoad; townId: string; busy: boolean }) {
  const [isSure, setIsSure] = useState(false)
  const [opening, run] = useAction()
  if (!isSure) {
    return (
      <Button
        busy={busy}
        aria-label={`It is open again: ${road.name}`}
        onClick={() => {
          setIsSure(true)
        }}
      >
        It is open again
      </Button>
    )
  }
  return (
    <>
      <Button
        look="act"
        busy={opening}
        onClick={() => {
          void run(
            () => changeTownHelp(townId, { list: 'roads', entry: null }, road),
            `${road.name} is open again. The mark is gone from every phone.`,
          )
        }}
      >
        Yes, everybody gets through
      </Button>
      <Button
        look="bare"
        onClick={() => {
          setIsSure(false)
        }}
      >
        Not yet
      </Button>
    </>
  )
}

function RoadRow({
  road,
  townId,
  onEdit,
}: {
  road: ClosedRoad
  townId: string
  onEdit: () => void
}) {
  const now = useNow(60_000)
  const [busy, run] = useAction()
  const { id: _, updatedAt, ...entry } = road
  const { name, state, note } = entry
  const isOld = isOldRoadWord(road, now)
  // The same place on the screen may just have become another button.
  const [paused, accept] = usePaused(`${state}:${String(isOld)}`)
  const say = (to: RoadState, done: string) => {
    if (to !== state) accept(`${to}:false`)
    void run(
      () => changeTownHelp(townId, { list: 'roads', entry: { ...entry, state: to } }, road),
      done,
    )
  }
  const other = OTHER[state]
  return (
    <li className="rounded-xl border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[17px] font-bold">{name}</p>
        <Tag tone={TONE[state]}>
          <Ban size={14} aria-hidden="true" /> {ROAD_STATE[state]}
        </Tag>
        {isOld && <Tag tone="warn">Is this still so?</Tag>}
      </div>
      {note && <p className="mt-1">{note}</p>}
      <p className="mt-1 text-[14px] text-quiet">
        Last said {ago(updatedAt, now)}
        {isOld && '. Phones now say that it was closed, and may be open again.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {isOld && (
          <Button
            look="act"
            {...{ busy, paused }}
            aria-label={`It is still so: ${name}`}
            onClick={() => {
              say(state, `${name}: everybody sees that it is still so.`)
            }}
          >
            It is still so
          </Button>
        )}
        <OpenAgain {...{ road, townId, busy }} />
        <Button
          {...{ busy, paused }}
          aria-label={`${other.label}: ${name}`}
          onClick={() => {
            say(other.to, `${name}: everybody sees “${ROAD_STATE[other.to]}”.`)
          }}
        >
          {other.label}
        </Button>
        <Button look="bare" aria-label={`Change ${name}`} onClick={onEdit}>
          Change
        </Button>
      </div>
    </li>
  )
}

function RoadsHead({
  town,
  isProvince,
  disabled,
  onNew,
}: {
  town: string
  isProvince: boolean
  disabled: boolean
  onNew: () => void
}) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      {isProvince && <h2 className="text-[17px] font-bold">{town}</h2>}
      <Button look={isProvince ? 'plain' : 'act'} disabled={disabled} onClick={onNew}>
        <Plus size={18} aria-hidden="true" /> Close a road
        <span className="sr-only"> in {town}</span>
      </Button>
    </div>
  )
}

function TownRoads({ townId }: { townId: string }) {
  const { scope } = useLive()
  const roads = useTownInfo(townId)?.roads
  const { editing, setEditing, close } = useEditing<ClosedRoad>()
  const town = townName(townId)
  const isProvince = scope.level === 'province'
  return (
    <section aria-label={`Closed roads in ${town}`} className="mb-6">
      <RoadsHead
        {...{ town, isProvince }}
        disabled={!roads}
        onNew={() => {
          setEditing('new')
        }}
      />
      {!roads && <Getting>Getting the closed roads in {town}…</Getting>}
      {roads?.length === 0 && <NoRoads isProvince={isProvince} />}
      <ul className="space-y-3">
        {roads?.map((road) => (
          <RoadRow
            key={road.id}
            {...{ road, townId }}
            onEdit={() => {
              setEditing(road)
            }}
          />
        ))}
      </ul>
      {editing && roads && (
        <RoadDialog
          {...{ townId, roads }}
          editing={editing === 'new' ? undefined : editing}
          onClose={close}
        />
      )}
    </section>
  )
}

function NoRoads({ isProvince }: { isProvince: boolean }) {
  if (isProvince) return <p className="text-[14px] text-quiet">None marked.</p>
  return (
    <Empty title="No road is marked as closed.">
      When a bridge floods or a tree falls, mark it here. Teams and citizens then see it before they
      drive there.
    </Empty>
  )
}

/** Citizens and responders see every change at once. */
export function Roads() {
  const towns = useMyTowns()
  return (
    <>
      <p className="mb-3 text-soft">
        Roads and bridges nobody should drive to. Citizens and responders see them on their map, and
        you see them when you choose who goes.
      </p>
      {towns.map((townId) => (
        <TownRoads key={townId} townId={townId} />
      ))}
    </>
  )
}
