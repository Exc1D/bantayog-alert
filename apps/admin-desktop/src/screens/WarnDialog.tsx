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
import { useLive } from '../data/LiveData'
import { TOWNS, townName } from '../lib/scope'
import { callables } from '../services/callables'
import { Button, Dialog, DialogButtons, Field, TextArea, Tick } from '../ui/ui'
import { useAction } from '../ui/Notices'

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
    </div>
  )
}

function whereLine(towns: ReadonlySet<string>, barangays: ReadonlySet<string>): string {
  if (towns.size === TOWNS.length) return 'The whole province'
  const names = [...towns].map(townName).join(', ')
  return barangays.size > 0 ? `${names}: ${[...barangays].join(', ')}` : names
}

function Preview({ values }: { values: DeclareAlertPayloadInput }) {
  return (
    <div className="rounded-xl border border-stop bg-stop/15 p-4">
      <p className="text-[18px] font-bold">{HAZARD_TYPE_LABELS[values.hazardType]}</p>
      <p className="text-[14px] text-soft">
        {whereLine(values.selectedMunicipalityIds, values.selectedBarangayIds)}
      </p>
      {values.roadName && <p className="mt-1 font-semibold">{values.roadName}</p>}
      <p className="mt-2 whitespace-pre-wrap text-[17px]">{values.message.trim()}</p>
    </div>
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
  const only = scope.level === 'town' ? scope.townId : undefined
  const first = only ?? about.townId
  const [values, setValues] = useState<DeclareAlertPayloadInput>({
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
  const [step, setStep] = useState<'write' | 'read' | 'leave'>('write')
  const [busy, run] = useAction()
  const set = (change: Partial<DeclareAlertPayloadInput>) => {
    setValues({ ...values, ...change })
  }
  const { hazardType, selectedMunicipalityIds: towns } = values
  const errors = validateDeclareAlertForm(values)
  const missing = Object.values(errors)[0]
  const needsPeriod = REQUIRES_EFFECTIVE_PERIOD.has(hazardType)
  const barangays = [...towns].flatMap((id) => BARANGAYS_BY_MUNICIPALITY[id] ?? [])

  if (step === 'leave') {
    return (
      <Dialog title="Throw away this warning?" onClose={onClose}>
        <p className="text-soft">It was not sent. What you wrote will be lost.</p>
        <DialogButtons>
          <Button look="stop" onClick={onClose}>
            Throw it away
          </Button>
          <Button
            look="act"
            onClick={() => {
              setStep('write')
            }}
          >
            Keep writing
          </Button>
        </DialogButtons>
      </Dialog>
    )
  }
  const leave = () => {
    if (values.message.trim()) setStep('leave')
    else onClose()
  }

  if (step === 'read') {
    return (
      <Dialog title="Read it once more" onClose={leave}>
        <Preview values={values} />
        <p className="mt-3 text-[14px] text-soft">
          It appears in the citizens’ app at once, and phones with alerts turned on get a message.
          You can hide it later, but not unsend it.
        </p>
        <DialogButtons>
          <Button
            onClick={() => {
              setStep('write')
            }}
          >
            Change it
          </Button>
          <Button
            look="stop"
            busy={busy}
            onClick={() => {
              void run(
                () => callables.declareAlert(buildDeclareAlertPayload(values)),
                'Warning sent.',
              ).then((ok) => {
                if (ok) onClose()
              })
            }}
          >
            <Megaphone size={18} aria-hidden="true" /> Send the warning now
          </Button>
        </DialogButtons>
      </Dialog>
    )
  }

  return (
    <Dialog title="Warn the public" onClose={leave}>
      <div className="space-y-4">
        <KindSelect
          value={hazardType}
          onChange={(next) => {
            set({ hazardType: next, selectedSectors: defaultSectorsForHazardType(next) })
          }}
        />
        {only ? (
          <p>
            <span className="text-[14px] font-semibold text-soft">Who gets it? </span>
            Everyone in <strong>{townName(only)}</strong>
          </p>
        ) : (
          <div>
            <Ticks
              label="Which towns?"
              options={[...TOWNS]}
              ticked={towns}
              onToggle={(id) => {
                set({
                  selectedMunicipalityIds: toggled(towns, id),
                  selectedBarangayIds: new Set(),
                })
              }}
            />
            <Button
              look="bare"
              className="mt-1"
              onClick={() => {
                set({
                  selectedMunicipalityIds: new Set(
                    towns.size === TOWNS.length ? [] : TOWNS.map((town) => town.id),
                  ),
                  selectedBarangayIds: new Set(),
                })
              }}
            >
              {towns.size === TOWNS.length ? 'Untick all' : 'Whole province'}
            </Button>
          </div>
        )}
        {barangays.length > 0 && towns.size === 1 && (
          <details>
            <summary className="min-h-9 cursor-pointer font-semibold text-info">
              Only some barangays
            </summary>
            <div className="mt-2 max-h-52 overflow-y-auto pr-1">
              <Ticks
                label="Name these barangays"
                options={barangays.map((name) => ({ id: name, label: name }))}
                ticked={values.selectedBarangayIds}
                onToggle={(name) => {
                  set({ selectedBarangayIds: toggled(values.selectedBarangayIds, name) })
                }}
              />
            </div>
          </details>
        )}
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
          hint={`Say what is happening and what people must do. ${String(MESSAGE_MAX - values.message.length)} letters left.`}
          placeholder="Flood on Vinzons Avenue. Move to the second floor or to the town gym now."
          rows={4}
          maxLength={MESSAGE_MAX}
          value={values.message}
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
      </div>
      <DialogButtons>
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
      {missing && hazardType && (
        <p role="status" className="mt-2 text-right text-[14px] text-warn">
          {missing}
        </p>
      )}
    </Dialog>
  )
}
