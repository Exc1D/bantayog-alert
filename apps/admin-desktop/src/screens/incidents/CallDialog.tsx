import { useEffect, useRef, useState } from 'react'
import { useBlocker, useNavigate } from 'react-router-dom'
import { MAX_LANDMARK } from '@bantayog/shared-validators'
import { logCall } from '../../data/actions'
import type { IdempotencyKey } from '../../services/callables'
import { useLive } from '../../data/LiveData'
import { BARANGAYS_BY_MUNICIPALITY } from '../../lib/declare-alert-options'
import type { Place, Severity } from '../../lib/incidents'
import { DANGER_OPTIONS, KIND_OPTIONS, toDanger, toKind, type Kind } from '../../lib/kinds'
import { TOWNS, type Scope } from '../../lib/scope'
import { isUnknown } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Field, Select, TextArea, TickRow } from '../../ui/ui'
import { toMobile } from '../people/person'
import { countOf, HOW_MANY_MISSING, InDanger, isCount, type PeopleThere } from './InDanger'
import { PickPlace } from './PickPlace'

const CHOOSE = { value: '', label: 'Choose…' }

interface Call extends PeopleThere {
  kind: Kind | undefined
  danger: Severity | undefined
  said: string
  townId: string
  barangay: string
  landmark: string
  /** They can show it on the map. */
  isPlaceKnown: boolean
  place: Place | undefined
  mobile: string
}

/** In the order of the form, so the first gap is the next thing to ask the caller. */
function whatIsMissing(call: Call): string | undefined {
  const gaps: [boolean, string][] = [
    [
      call.mobile.trim() !== '' && toMobile(call.mobile) === null,
      'Write an 11-digit mobile number, or leave it empty.',
    ],
    [call.townId === '', 'Choose the town.'],
    [
      !call.isPlaceKnown && !call.barangay && call.landmark.trim() === '',
      'Say where: the barangay, what is near them, or on the map.',
    ],
    [call.isPlaceKnown && !call.place, 'Move the map until the pin stands on the place.'],
    [!call.kind, 'Choose what happened.'],
    [!call.danger, 'Choose how bad it is.'],
    [!isCount(countOf(call)), HOW_MANY_MISSING],
    [call.said.trim() === '', 'Write what they said.'],
  ]
  return gaps.find(([isGap]) => isGap)?.[1]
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
      <InDanger value={call} set={set} />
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
        <PickPlace
          townId={call.townId}
          place={call.place}
          onMove={(place) => {
            set({ place })
          }}
        />
      )}
    </>
  )
}

const blank = (scope: Scope): Call => ({
  ...{ kind: undefined, danger: undefined, said: '', trapped: false, hurt: false, people: '' },
  ...{ barangay: '', landmark: '', isPlaceKnown: false, place: undefined, mobile: '' },
  townId: scope.level === 'province' ? '' : scope.townId,
})

const isSame = (a: Call, b: Call) => JSON.stringify(a) === JSON.stringify(b)

/** A complete call, in the words of the server. */
function toSend(call: Call & { kind: Kind; danger: Severity }) {
  const people = countOf(call)
  const phone = toMobile(call.mobile)
  return {
    ...{ municipalityId: call.townId, reportType: call.kind, severity: call.danger },
    description: call.said.trim(),
    ...(call.place && { location: { lat: call.place.lat, lng: call.place.lng } }),
    ...(call.landmark.trim() && { landmark: call.landmark.trim() }),
    ...(call.barangay && { barangayId: call.barangay }),
    ...(phone && { callerPhone: phone }),
    ...{ trapped: call.trapped, hurt: call.hurt },
    ...(people !== undefined && { people }),
  }
}

/** Reloading or closing the page would lose what the caller said. The browser asks first. */
function useAskBeforeLeaving(isWritten: boolean) {
  useEffect(() => {
    if (!isWritten) return
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [isWritten])
}

/** The same call keeps its key, so pressing Save again can never write it down twice. */
function useSaveCall() {
  const tried = useRef<{ call: Call; key: IdempotencyKey } | null>(null)
  return async (call: Call & { kind: Kind; danger: Severity }): Promise<string> => {
    const before = tried.current
    const key = before && isSame(before.call, call) ? before.key : crypto.randomUUID()
    tried.current = { call, key }
    try {
      return (await logCall(toSend(call), key)).reportId
    } catch (err) {
      throw isUnknown(err) ? new Error('The call may be saved', { cause: err }) : err
    }
  }
}

function ThrowAway({ onKeep, onThrow }: { onKeep: () => void; onThrow: () => void }) {
  return (
    <Dialog title="Throw this call away?" onClose={onKeep} isKept>
      <p className="text-soft">What you wrote down is not saved yet.</p>
      <DialogButtons>
        <Button look="stop" onClick={onThrow}>
          Throw it away
        </Button>
        <Button look="act" onClick={onKeep}>
          Keep writing
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** Somebody called, came in, or was heard on the radio. It becomes an incident like any other. */
export function CallDialog({ onClose }: { onClose: () => void }) {
  const { scope } = useLive()
  const navigate = useNavigate()
  const [busy, run] = useAction()
  const [empty] = useState(() => blank(scope))
  const [call, setCall] = useState(empty)
  const [isLeaving, setLeaving] = useState(false)
  const isWritten = !isSame(call, empty)
  useAskBeforeLeaving(isWritten)
  const isSaved = useRef(false)
  // The Back button of a phone would take the form and every word in it along.
  const way = useBlocker(() => isWritten && !isSaved.current)
  const saveCall = useSaveCall()
  const set = (change: Partial<Call>) => {
    setCall({ ...call, ...change })
  }
  const missing = whatIsMissing(call)
  const leave = () => {
    if (isWritten) setLeaving(true)
    else onClose()
  }

  const save = async () => {
    const { kind, danger } = call
    if (!kind || !danger) return
    let reportId = ''
    const ok = await run(async () => {
      reportId = await saveCall({ ...call, kind, danger })
    }, 'Written down.')
    if (!ok) return
    isSaved.current = true
    onClose()
    void navigate(`/incidents/${reportId}`)
  }

  if (isLeaving || way.state === 'blocked') {
    return (
      <ThrowAway
        onThrow={() => {
          onClose()
          way.proceed?.()
        }}
        onKeep={() => {
          way.reset?.()
          setLeaving(false)
        }}
      />
    )
  }
  return (
    <Dialog title="Write down a call" onClose={leave} isKept>
      <div className="space-y-4">
        {/* First what is lost when the line drops: how to call back, and where to go. */}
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
        <Where call={call} set={set} />
        <What call={call} set={set} />
      </div>
      <DialogButtons missing={missing}>
        <Button onClick={leave}>Go back</Button>
        <Button look="act" busy={busy} disabled={missing !== undefined} onClick={() => void save()}>
          Save and open it
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
