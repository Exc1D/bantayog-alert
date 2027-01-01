import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MAX_LANDMARK, MAX_PEOPLE_NEEDING_HELP } from '@bantayog/shared-validators'
import { logCall } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { BARANGAYS_BY_MUNICIPALITY } from '../../lib/declare-alert-options'
import type { Place, Severity } from '../../lib/incidents'
import { DANGER_OPTIONS, KIND_OPTIONS, toDanger, toKind, type Kind } from '../../lib/kinds'
import { outsideTown, TOWNS } from '../../lib/scope'
import { MapGuard } from '../../providers/ErrorBoundary'
import { useAction } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Field, Select, TextArea, Tick } from '../../ui/ui'
import { toMobile } from '../people/person'
import PlaceMap from './PlaceMap'

const CHOOSE = { value: '', label: 'Choose…' }

interface Call {
  kind: Kind | undefined
  danger: Severity | undefined
  said: string
  trapped: boolean
  hurt: boolean
  people: string
  townId: string
  barangay: string
  landmark: string
  /** They can show it on the map. */
  isPlaceKnown: boolean
  place: Place | undefined
  mobile: string
}

const peopleIn = ({ people }: Call) => (people.trim() === '' ? undefined : Number(people))
const isCount = (people: number | undefined) =>
  people === undefined ||
  (Number.isInteger(people) && people > 0 && people <= MAX_PEOPLE_NEEDING_HELP)

/** In the order of the form, so the first gap is the next thing to ask the caller. */
function whatIsMissing(call: Call): string | undefined {
  const gaps: [boolean, string][] = [
    [!call.kind, 'Choose what happened.'],
    [!call.danger, 'Choose how bad it is.'],
    [call.said.trim() === '', 'Write what they said.'],
    [!isCount(peopleIn(call)), 'Write how many people as a number, or leave it empty.'],
    [call.townId === '', 'Choose the town.'],
    [
      !call.isPlaceKnown && !call.barangay && call.landmark.trim() === '',
      'Say where: the barangay, what is near them, or on the map.',
    ],
    [call.isPlaceKnown && !call.place, 'Move the map until the pin stands on the place.'],
    [
      call.mobile.trim() !== '' && toMobile(call.mobile) === null,
      'Write an 11-digit mobile number, or leave it empty.',
    ],
  ]
  return gaps.find(([isGap]) => isGap)?.[1]
}

function TickRow({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: () => void
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
      <Tick type="checkbox" checked={checked} onChange={onChange} />
      {label}
    </label>
  )
}

interface PartProps {
  call: Call
  set: (change: Partial<Call>) => void
}

function What({ call, set }: PartProps) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="What happened?"
          value={call.kind ?? ''}
          onChange={(value) => {
            set({ kind: toKind(value) })
          }}
          options={[CHOOSE, ...KIND_OPTIONS]}
        />
        <Select
          label="How bad is it?"
          value={call.danger ?? ''}
          onChange={(value) => {
            set({ danger: toDanger(value) })
          }}
          options={[CHOOSE, ...DANGER_OPTIONS]}
        />
      </div>
      <div className="grid grid-cols-2 gap-x-3">
        <TickRow
          label="People are trapped"
          checked={call.trapped}
          onChange={() => {
            set({ trapped: !call.trapped })
          }}
        />
        <TickRow
          label="People are hurt"
          checked={call.hurt}
          onChange={() => {
            set({ hurt: !call.hurt })
          }}
        />
      </div>
      {(call.trapped || call.hurt) && (
        <Field
          label="How many people? (if they know)"
          inputMode="numeric"
          autoComplete="off"
          value={call.people}
          onChange={(e) => {
            set({ people: e.target.value })
          }}
        />
      )}
      <TextArea
        label="What did they say?"
        placeholder="Water is up to the second floor. Two children are with them."
        maxLength={1000}
        value={call.said}
        onChange={(e) => {
          set({ said: e.target.value })
        }}
      />
    </>
  )
}

function Where({ call, set }: PartProps) {
  const { scope } = useLive()
  const barangays = BARANGAYS_BY_MUNICIPALITY[call.townId] ?? []
  const farOff = call.place && outsideTown(call.place, call.townId)
  return (
    <>
      {scope.level === 'province' && (
        <Select
          label="Town"
          value={call.townId}
          onChange={(townId) => {
            // The other town has other barangays, and its map starts elsewhere.
            set({ townId, barangay: '', place: undefined })
          }}
          options={[CHOOSE, ...TOWNS.map(({ id, label }) => ({ value: id, label }))]}
        />
      )}
      {call.townId && (
        <Select
          label="Barangay"
          value={call.barangay}
          onChange={(barangay) => {
            set({ barangay })
          }}
          options={[
            { value: '', label: 'Not known' },
            ...barangays.map((name) => ({ value: name, label: name })),
          ]}
        />
      )}
      <Field
        label="What is near them?"
        placeholder="Across from the Shell station, Purok 3"
        autoComplete="off"
        maxLength={MAX_LANDMARK}
        value={call.landmark}
        onChange={(e) => {
          set({ landmark: e.target.value })
        }}
      />
      {call.townId && (
        <TickRow
          label="I can show the place on the map"
          checked={call.isPlaceKnown}
          onChange={() => {
            set({ isPlaceKnown: !call.isPlaceKnown, place: undefined })
          }}
        />
      )}
      {call.townId && call.isPlaceKnown && (
        <div>
          <p className="mb-1.5 text-[14px] text-soft">
            Move the map until the pin stands on the place.
          </p>
          <div className="isolate h-56 overflow-hidden rounded-lg border border-line">
            <MapGuard>
              <PlaceMap
                key={call.townId}
                start={undefined}
                townId={call.townId}
                onMove={(place) => {
                  set({ place })
                }}
              />
            </MapGuard>
          </div>
          {farOff && <p className="mt-1 text-[14px] font-semibold text-warn">It is {farOff}.</p>}
        </div>
      )}
    </>
  )
}

/** Somebody called, came in, or was heard on the radio. It becomes an incident like any other. */
export function CallDialog({ onClose }: { onClose: () => void }) {
  const { scope } = useLive()
  const navigate = useNavigate()
  const [busy, run] = useAction()
  const [call, setCall] = useState<Call>({
    ...{ kind: undefined, danger: undefined, said: '', trapped: false, hurt: false, people: '' },
    ...{ barangay: '', landmark: '', isPlaceKnown: false, place: undefined, mobile: '' },
    townId: scope.level === 'province' ? '' : scope.townId,
  })
  const set = (change: Partial<Call>) => {
    setCall({ ...call, ...change })
  }
  const missing = whatIsMissing(call)

  const save = async () => {
    const { kind, danger, townId } = call
    const people = peopleIn(call)
    const phone = toMobile(call.mobile)
    if (!kind || !danger) return
    let reportId = ''
    const ok = await run(async () => {
      const made = await logCall({
        ...{ municipalityId: townId, reportType: kind, severity: danger },
        description: call.said.trim(),
        ...(call.place && { location: { lat: call.place.lat, lng: call.place.lng } }),
        ...(call.landmark.trim() && { landmark: call.landmark.trim() }),
        ...(call.barangay && { barangayId: call.barangay }),
        ...(phone && { callerPhone: phone }),
        ...{ trapped: call.trapped, hurt: call.hurt },
        ...((call.trapped || call.hurt) && people !== undefined && { people }),
      })
      reportId = made.reportId
    }, 'Written down.')
    if (!ok) return
    onClose()
    void navigate(`/incidents/${reportId}`)
  }

  return (
    <Dialog title="Write down a call" onClose={onClose}>
      <div className="space-y-4">
        <What call={call} set={set} />
        <Where call={call} set={set} />
        <Field
          label="Their mobile number"
          hint="So you can call them back. Leave it empty if they gave none."
          type="tel"
          autoComplete="off"
          placeholder="0917 123 4567"
          value={call.mobile}
          onChange={(e) => {
            set({ mobile: e.target.value })
          }}
        />
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button look="act" busy={busy} disabled={missing !== undefined} onClick={() => void save()}>
          Save and open it
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
