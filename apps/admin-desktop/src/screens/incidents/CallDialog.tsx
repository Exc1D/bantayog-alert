import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker, useNavigate } from 'react-router-dom'
import { MAX_LANDMARK } from '@bantayog/shared-validators'
import { joinReports, logCall } from '../../data/actions'
import type { IdempotencyKey } from '../../services/callables'
import { useLive } from '../../data/LiveData'
import { BARANGAYS_BY_MUNICIPALITY } from '../../lib/declare-alert-options'
import type { Place, Severity } from '../../lib/incidents'
import { DANGER_OPTIONS, KIND_OPTIONS, toDanger, toKind, type Kind } from '../../lib/kinds'
import { TOWNS, type Scope } from '../../lib/scope'
import { isUnknown } from '../../lib/words'
import { useAction, useNotices } from '../../ui/Notices'
import { Button, Dialog, DialogButtons, Field, Select, TextArea, TickRow } from '../../ui/ui'
import { toMobile } from '../people/person'
import { countOf, HOW_MANY_MISSING, InDanger, isCount, type PeopleThere } from './InDanger'
import { PickPlace } from './PickPlace'
import { ReportedBefore } from './ReportedBefore'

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

type WholeCall = Call & { kind: Kind; danger: Severity }

interface Saved {
  reportId: string
  /** The server would not make them one, so somebody has to. */
  isTwice: boolean
}

const WRITTEN_TWICE =
  'This call was written down twice. Open the other one and press “Same as another”.'

const isJoined = (keep: string, others: string[]): Promise<boolean> =>
  joinReports(keep, others).then(
    () => true,
    (err: unknown) => {
      console.warn('[call] written down twice', err)
      return false
    },
  )

/**
 * The same call keeps its key, so pressing Save again can never write it down twice.
 * If the words changed after an answer was lost, the first one may be an incident
 * already. Then the two become one: two teams must not go to one roof.
 */
function useSaveCall() {
  const tried = useRef<{ call: WholeCall; key: IdempotencyKey }[]>([])
  const saveAll = async (): Promise<Saved> => {
    const saved: string[] = []
    for (const one of [...tried.current]) {
      try {
        saved.push((await logCall(toSend(one.call), one.key)).reportId)
      } catch (err) {
        if (isUnknown(err)) throw new Error('The call may be saved', { cause: err })
        // The server said no, so this one is not written down.
        tried.current = tried.current.filter((other) => other !== one)
        if (saved.length === 0 && tried.current.length === 0) throw err
      }
    }
    const last = saved.pop() ?? ''
    return { reportId: last, isTwice: saved.length > 0 && !(await isJoined(last, saved)) }
  }
  return (call: WholeCall): Promise<Saved> => {
    if (!tried.current.some((one) => isSame(one.call, call))) {
      tried.current = [...tried.current, { call, key: crypto.randomUUID() }]
    }
    return saveAll()
  }
}

/**
 * A phone throws pages away to save memory. What was written stays in this tab only,
 * for this person only, because there is a caller's number in it.
 */
function useDraft(uid: string, empty: Call) {
  const key = `call:${uid}`
  const [draft] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Partial<Call> | null
      return saved && { ...empty, ...saved }
    } catch (err) {
      console.warn('[call] could not read what was written', err)
      return null
    }
  })
  const keep = useCallback(
    (call: Call | null) => {
      try {
        if (call) sessionStorage.setItem(key, JSON.stringify(call))
        else sessionStorage.removeItem(key)
      } catch (err) {
        console.warn('[call] could not keep what was written', err)
      }
    },
    [key],
  )
  return { draft, keep }
}

function useCallForm(scope: Scope) {
  const [empty] = useState(() => blank(scope))
  const { draft, keep } = useDraft(scope.uid, empty)
  const [call, setCall] = useState(draft ?? empty)
  return {
    call,
    set: (change: Partial<Call>) => {
      const next = { ...call, ...change }
      setCall(next)
      keep(next)
    },
    isWritten: !isSame(call, empty),
    /** More than the number, which the other incident has as well. */
    isMoreWritten: !isSame({ ...call, mobile: '' }, empty),
    /** From before the page was thrown away. */
    isOld: draft !== null,
    forget: () => {
      keep(null)
    },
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
  const notices = useNotices()
  const { call, set, isWritten, isMoreWritten, isOld, forget } = useCallForm(scope)
  const [isLeaving, setLeaving] = useState(false)
  useAskBeforeLeaving(isWritten)
  const isSaved = useRef(false)
  // The Back button of a phone would take the form and every word in it along.
  const way = useBlocker(() => isWritten && !isSaved.current)
  const saveCall = useSaveCall()
  const missing = whatIsMissing(call)
  const leave = () => {
    if (isWritten) setLeaving(true)
    else onClose()
  }

  /** They called before. What was written here besides the number is not lost without a word. */
  const openOther = (id: string) => {
    if (!isMoreWritten) {
      isSaved.current = true
      forget()
      onClose()
    }
    void navigate(`/incidents/${id}`)
  }

  const save = async () => {
    const { kind, danger } = call
    if (!kind || !danger) return
    let saved: Saved | undefined
    await run(async () => {
      saved = await saveCall({ ...call, kind, danger })
    }, 'Written down.')
    if (!saved) return
    if (saved.isTwice) notices.failed(WRITTEN_TWICE)
    isSaved.current = true
    forget()
    onClose()
    void navigate(`/incidents/${saved.reportId}`)
  }

  if (isLeaving || way.state === 'blocked') {
    return (
      <ThrowAway
        onThrow={() => {
          forget()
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
        {isOld && <p className="font-semibold text-info">You had written this before.</p>}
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
        <ReportedBefore mobile={call.mobile} onOpen={openOther} />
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
