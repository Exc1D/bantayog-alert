import { useId, useState } from 'react'
import { Megaphone } from 'lucide-react'
import {
  buildDeclareAlertPayload,
  defaultSectorsForHazardType,
  REQUIRES_EFFECTIVE_PERIOD,
  SHOWS_ROAD_NAME,
  validateDeclareAlertForm,
  type DeclareAlertPayloadInput,
} from '../lib/declare-alert-form'
import {
  BARANGAYS_BY_MUNICIPALITY,
  HAZARD_GROUPS,
  HAZARD_TYPE_LABELS,
  SECTOR_LABELS,
} from '../lib/declare-alert-options'
import { isEmergencyWarning, warningDetails } from '@bantayog/shared-validators'
import { useLive } from '../data/LiveData'
import { useNow } from '../data/useNow'
import { TOWNS, townName } from '../lib/scope'
import { factsOf, headlineOf, townsLine, type Warning } from '../lib/warnings'
import { callables } from '../services/callables'
import { Button, Dialog, DialogButtons, Field, TextArea, Tick } from '../ui/ui'
import { useAction } from '../ui/Notices'
import { RoadWindow } from './incidents/CloseRoad'
import { WhoHearsIt } from './public/PhonesThatRing'
import { useSendAndRing } from './public/useSendAndRing'

const MESSAGE_MAX = 500
// Only these orders are about a kind of office or school.
const FOR_SECTORS = new Set(['class_suspension', 'work_suspension'])
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function toggled(set: ReadonlySet<string>, item: string): Set<string> {
  const next = new Set(set)
  if (!next.delete(item)) next.add(item)
  return next
}

function Ticks({
  label,
  options,
  ticked,
  onToggle,
}: {
  label: string
  options: { id: string; label: string }[]
  ticked: ReadonlySet<string>
  onToggle: (id: string) => void
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-[14px] font-semibold text-soft">{label}</legend>
      <div className="grid grid-cols-2 gap-1.5">
        {options.map((option) => (
          <label
            key={option.id}
            className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 ${ticked.has(option.id) ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
          >
            <Tick
              type="checkbox"
              checked={ticked.has(option.id)}
              onChange={() => {
                onToggle(option.id)
              }}
            />
            <span className="min-w-0 truncate">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function KindSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[14px] font-semibold text-soft">
        What is it about?
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
        }}
        className="min-h-11 w-full rounded-lg border border-line bg-base px-3 text-ink"
      >
        <option value="">Choose…</option>
        {HAZARD_GROUPS.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.types.map((type) => (
              <option key={type} value={type}>
                {HAZARD_TYPE_LABELS[type]}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {value && (
        <p className="mt-1 text-[13px] text-quiet">
          {isEmergencyWarning(value)
            ? 'Phones show it as an emergency, with what to do, where to go and whom to call.'
            : 'Phones show it as information, not as an emergency.'}
        </p>
      )}
      {SHOWS_ROAD_NAME.has(value) && (
        <p className="mt-1 text-[14px] font-semibold text-warn">
          This does not put it on the map, and teams do not hear of it. Mark the road too.
        </p>
      )}
    </div>
  )
}

/** Word for word what every phone shows. */
export function Preview({
  hazard,
  townIds,
  details,
  message,
}: Pick<Warning, 'hazard' | 'townIds' | 'details' | 'message'>) {
  return (
    <div className="rounded-xl border border-stop bg-stop/15 p-4">
      <p className="text-[18px] font-bold">{headlineOf(hazard, details)}</p>
      <p className="text-[14px] text-soft">{townsLine(townIds)}</p>
      {factsOf(details).map((fact) => (
        <p key={fact} className="mt-1 font-semibold">
          {fact}
        </p>
      ))}
      <p className="mt-2 whitespace-pre-wrap text-[17px]">{message.trim()}</p>
    </div>
  )
}

type Values = DeclareAlertPayloadInput
type Change = (change: Partial<Values>) => void

function TownPicker({ towns, set }: { towns: ReadonlySet<string>; set: Change }) {
  const all = towns.size === TOWNS.length
  const choose = (next: Set<string>) => {
    set({ selectedMunicipalityIds: next, selectedBarangayIds: new Set() })
  }
  return (
    <div>
      <Ticks
        label="Which towns?"
        options={[...TOWNS]}
        ticked={towns}
        onToggle={(id) => {
          choose(toggled(towns, id))
        }}
      />
      <Button
        look="bare"
        className="mt-1"
        onClick={() => {
          choose(new Set(all ? [] : TOWNS.map((town) => town.id)))
        }}
      >
        {all ? 'Untick all' : 'Whole province'}
      </Button>
    </div>
  )
}

/** Only for a warning to one town: barangay names repeat between towns. */
export function BarangayPicker({
  townIds,
  ticked,
  onChange,
}: {
  townIds: Iterable<string>
  ticked: ReadonlySet<string>
  onChange: (ticked: ReadonlySet<string>) => void
}) {
  const [townId, ...others] = townIds
  const names = townId && others.length === 0 ? (BARANGAYS_BY_MUNICIPALITY[townId] ?? []) : []
  if (names.length === 0) return null
  return (
    <details>
      <summary className="min-h-9 cursor-pointer font-semibold text-info">
        {ticked.size > 0 ? `Only in ${[...ticked].join(', ')}` : 'Only some barangays'}
      </summary>
      <div className="mt-2 max-h-52 overflow-y-auto pr-1">
        <Ticks
          label="Name these barangays"
          options={names.map((name) => ({ id: name, label: name }))}
          ticked={ticked}
          onToggle={(name) => {
            onChange(toggled(ticked, name))
          }}
        />
      </div>
    </details>
  )
}

function When({ values, set }: { values: Values; set: Change }) {
  const needsPeriod = REQUIRES_EFFECTIVE_PERIOD.has(values.hazardType)
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {needsPeriod && (
        <Field
          label="Starts"
          type="datetime-local"
          value={values.effectiveFrom}
          onChange={(e) => {
            set({ effectiveFrom: e.target.value })
          }}
        />
      )}
      <Field
        label={needsPeriod ? 'Ends' : 'Ends (if you know)'}
        type="datetime-local"
        value={values.effectiveUntil}
        onChange={(e) => {
          set({ effectiveUntil: e.target.value })
        }}
      />
    </div>
  )
}

function WarningForm({ values, set }: { values: Values; set: Change }) {
  const { scope } = useLive()
  const { hazardType, message } = values
  return (
    <div className="space-y-4">
      <KindSelect
        value={hazardType}
        onChange={(next) => {
          set({ hazardType: next, selectedSectors: defaultSectorsForHazardType(next) })
        }}
      />
      {scope.level === 'town' ? (
        <p>
          <span className="text-[14px] font-semibold text-soft">Who gets it? </span>
          Everyone in <strong>{townName(scope.townId)}</strong>
        </p>
      ) : (
        <TownPicker towns={values.selectedMunicipalityIds} set={set} />
      )}
      <BarangayPicker
        townIds={values.selectedMunicipalityIds}
        ticked={values.selectedBarangayIds}
        onChange={(selectedBarangayIds) => {
          set({ selectedBarangayIds })
        }}
      />
      {SHOWS_ROAD_NAME.has(hazardType) && (
        <Field
          label="Which road or bridge?"
          maxLength={200}
          value={values.roadName}
          onChange={(e) => {
            set({ roadName: e.target.value })
          }}
        />
      )}
      <TextArea
        label="Message"
        hint={`Say what is happening and what people must do. ${String(MESSAGE_MAX - message.length)} letters left.`}
        placeholder="Flood on Vinzons Avenue. Move to the second floor or to the town gym now."
        rows={4}
        maxLength={MESSAGE_MAX}
        value={message}
        onChange={(e) => {
          set({ message: e.target.value })
        }}
      />
      {FOR_SECTORS.has(hazardType) && (
        <Ticks
          label="Who is it for?"
          options={Object.entries(SECTOR_LABELS)
            .filter(([id]) => id !== 'all')
            .map(([id, label]) => ({ id, label }))}
          ticked={values.selectedSectors}
          onToggle={(id) => {
            set({ selectedSectors: toggled(values.selectedSectors, id) })
          }}
        />
      )}
      <When values={values} set={set} />
    </div>
  )
}

function LeaveDialog({ onLeave, onStay }: { onLeave: () => void; onStay: () => void }) {
  return (
    <Dialog title="Throw away this warning?" onClose={onLeave}>
      <p className="text-soft">It was not sent. What you wrote will be lost.</p>
      <DialogButtons>
        <Button look="stop" onClick={onLeave}>
          Throw it away
        </Button>
        <Button look="act" onClick={onStay}>
          Keep writing
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function ReadDialog({
  values,
  onChange,
  onLeave,
  onSent,
}: {
  values: Values
  onChange: () => void
  onLeave: () => void
  onSent: () => void
}) {
  const [busy, run] = useAction()
  const sendAndRing = useSendAndRing()
  const send = () => {
    void sendAndRing(
      'Warning sent.',
      (action) => run(action, 'Warning sent.'),
      () => callables.declareAlert(buildDeclareAlertPayload(values)),
    ).then((ok) => {
      if (ok) onSent()
    })
  }
  return (
    <Dialog title="Read it once more" onClose={onLeave}>
      <Preview
        hazard={values.hazardType}
        townIds={[...values.selectedMunicipalityIds]}
        details={warningDetails({ ...buildDeclareAlertPayload(values) })}
        message={values.message}
      />
      <WhoHearsIt townIds={[...values.selectedMunicipalityIds]} />
      <p className="mt-3 text-[14px] text-soft">
        It appears in the citizens’ app at once. You can change it or end it later, but not unsend
        it.
      </p>
      <DialogButtons>
        <Button onClick={onChange}>Change it</Button>
        <Button look="stop" busy={busy} onClick={send}>
          <Megaphone size={18} aria-hidden="true" /> Send the warning now
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/** A warning about a closed road leaves it open on every map, and for every team. */
function MarkItToo({
  values: { selectedMunicipalityIds, roadName },
  onClose,
}: {
  values: Values
  onClose: () => void
}) {
  const [townId = ''] = selectedMunicipalityIds
  return (
    <RoadWindow
      {...{ townId, onClose }}
      name={roadName.trim()}
      leave="Not now"
      about="The warning is sent. Now show where it is, so that it is on every map and teams hear of it."
    />
  )
}

/** Write it, read it once more the way citizens will, then send it. */
export function WarnDialog({
  about,
  onClose,
}: {
  about: { townId?: string; incidentId?: string }
  onClose: () => void
}) {
  const { scope } = useLive()
  const first = scope.level === 'town' ? scope.townId : about.townId
  const [values, setValues] = useState<Values>({
    hazardType: '',
    selectedMunicipalityIds: new Set(first ? [first] : []),
    selectedBarangayIds: new Set(),
    selectedSectors: new Set(),
    effectiveFrom: '',
    effectiveUntil: '',
    expectedResolutionAt: '',
    roadName: '',
    message: '',
    reportId: about.incidentId && UUID.test(about.incidentId) ? about.incidentId : undefined,
  })
  const now = useNow()
  const [step, setStep] = useState<'write' | 'read' | 'leave' | 'mark'>('write')
  const write = () => {
    setStep('write')
  }
  const leave = () => {
    if (values.message.trim()) setStep('leave')
    else onClose()
  }
  if (step === 'mark') return <MarkItToo values={values} onClose={onClose} />
  if (step === 'leave') return <LeaveDialog onLeave={onClose} onStay={write} />
  if (step === 'read') {
    // A road lies in one town. For more of them nobody knows which one.
    const isRoad =
      SHOWS_ROAD_NAME.has(values.hazardType) && values.selectedMunicipalityIds.size === 1
    const sent = () => {
      if (isRoad) setStep('mark')
      else onClose()
    }
    return <ReadDialog values={values} onChange={write} onLeave={leave} onSent={sent} />
  }
  const missing = values.hazardType
    ? Object.values(validateDeclareAlertForm(values, now))[0]
    : 'Choose what it is about.'
  return (
    <Dialog title="Warn the public" onClose={leave}>
      <WarningForm
        values={values}
        set={(change) => {
          setValues({ ...values, ...change })
        }}
      />
      <DialogButtons missing={missing}>
        <Button onClick={leave}>Go back</Button>
        <Button
          look="act"
          disabled={missing !== undefined}
          onClick={() => {
            setStep('read')
          }}
        >
          Next: read it once more
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
