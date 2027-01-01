import { useCallback, useState } from 'react'
import { Phone, Plus } from 'lucide-react'
import type { TownNumber } from '@bantayog/shared-validators'
import { useMyTowns } from '../../data/useMyTowns'
import { useTownInfo, type TownContact, type TownInfo } from '../../data/useTownInfo'
import { isHotline, normalizeHotlineForm, validateHotlineForm } from '../../lib/hotline-form'
import { townName } from '../../lib/scope'
import { callables } from '../../services/callables'
import { Button, Dialog, DialogButtons, Field } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { useEntry } from './useEntry'

/** What someone else changed since the window opened. */
function justChanged(before: TownContact, now: TownContact): string | null {
  if (now.hotline !== before.hotline)
    return `The hotline was just changed to ${now.hotline}. Look at it first.`
  return now.office === before.office
    ? null
    : `Who answers was just changed to “${now.office}”. Look at it first.`
}

function HotlineDialog({
  townId,
  contact,
  onClose,
}: {
  townId: string
  contact: TownContact
  onClose: () => void
}) {
  // An old window must never put an old number back.
  const [before] = useState(contact)
  const [office, setOffice] = useState(contact.office || `${townName(townId)} MDRRMO`)
  const [hotline, setHotline] = useState(contact.hotline)
  const { act, busy, isOver } = useWindow(onClose, justChanged(before, contact))
  const values = normalizeHotlineForm({ mdrrmoLabel: office, mdrrmoHotline: hotline })
  const missing = Object.values(validateHotlineForm(values))[0]
  const save = () =>
    callables.updateMunicipalityContact({
      municipalityId: townId,
      ...values,
      seen: { mdrrmoLabel: before.office, mdrrmoHotline: before.hotline },
    })
  if (isOver) return null
  return (
    <Dialog title={`Hotline of ${townName(townId)}`} onClose={onClose}>
      <div className="space-y-4">
        <Field
          label="Number"
          type="tel"
          autoComplete="off"
          hint="Call it yourself first. Citizens in danger will use it."
          value={hotline}
          onChange={(e) => {
            setHotline(e.target.value)
          }}
        />
        <Field
          label="Who answers?"
          value={office}
          onChange={(e) => {
            setOffice(e.target.value)
          }}
        />
      </div>
      <DialogButtons>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== undefined}
          onClick={() => {
            const mine = { office: values.mdrrmoLabel, hotline: values.mdrrmoHotline }
            void act(save, 'Saved. Citizens see it now.', justChanged(before, mine) ?? undefined)
          }}
        >
          Save
        </Button>
      </DialogButtons>
      {missing && hotline && <p className="mt-2 text-right text-[14px] text-warn">{missing}</p>}
    </Dialog>
  )
}

function whatIsMissing(name: string, phone: string): string | undefined {
  if (name.trim() === '') return 'Write who answers.'
  return isHotline(phone) ? undefined : 'Write a full phone number, like (054) 721-1216.'
}

/** Police, fire station, hospital. */
function NumberDialog({
  townId,
  numbers,
  editing,
  onClose,
}: {
  townId: string
  numbers: TownNumber[]
  /** Undefined for a new one. */
  editing: TownNumber | undefined
  onClose: () => void
}) {
  const [name, setName] = useState(editing?.name ?? '')
  const [phone, setPhone] = useState(editing?.phone ?? '')
  const { save, busy, isOver } = useEntry({ townId, entries: numbers, editing, onClose })
  const missing = whatIsMissing(name, phone)
  if (isOver) return null
  return (
    <Dialog
      title={editing ? `Change ${editing.name}` : `Add a number for ${townName(townId)}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <Field
          label="Who answers?"
          placeholder="Daet Fire Station"
          autoComplete="off"
          maxLength={80}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
          }}
        />
        <Field
          label="Number"
          type="tel"
          autoComplete="off"
          hint="Call it yourself first. Citizens in danger will use it."
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value)
          }}
        />
      </div>
      <DialogButtons missing={missing}>
        {editing && (
          <Button
            look="bare"
            busy={busy}
            className="sm:mr-auto"
            onClick={() => {
              void save({ list: 'numbers', entry: null }, 'Nobody sees it any more.')
            }}
          >
            Take it off the list
          </Button>
        )}
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== undefined}
          onClick={() => {
            const entry = { name: name.trim(), phone: phone.trim() }
            void save({ list: 'numbers', entry }, 'Saved. Citizens see it now.')
          }}
        >
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

function MoreNumbers({ townId, info }: { townId: string; info: TownInfo }) {
  const [editing, setEditing] = useState<TownNumber | 'new'>()
  const close = useCallback(() => {
    setEditing(undefined)
  }, [])
  return (
    <>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {info.numbers.map((one) => (
          <li key={one.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
            <span className="min-w-0 flex-1 basis-40">
              <span className="block font-semibold">{one.name}</span>
              <span className="tnum block text-soft">{one.phone}</span>
            </span>
            <Button
              look="bare"
              onClick={() => {
                setEditing(one)
              }}
            >
              Change<span className="sr-only"> {one.name}</span>
            </Button>
          </li>
        ))}
      </ul>
      <Button
        look="bare"
        className="-ml-4"
        onClick={() => {
          setEditing('new')
        }}
      >
        <Plus size={18} aria-hidden="true" /> Add police, fire or a hospital
        <span className="sr-only"> in {townName(townId)}</span>
      </Button>
      {editing && (
        <NumberDialog
          townId={townId}
          numbers={info.numbers}
          editing={editing === 'new' ? undefined : editing}
          onClose={close}
        />
      )}
    </>
  )
}

function Hotline({ info }: { info: TownInfo | undefined }) {
  if (!info) return <span className="block">Loading…</span>
  if (!info.hotline) return <span className="block text-warn">No number saved yet</span>
  return <span className="tnum block text-[17px]">{info.hotline}</span>
}

function TownNumbers({ townId }: { townId: string }) {
  const [editing, setEditing] = useState(false)
  const info = useTownInfo(townId)
  const close = useCallback(() => {
    setEditing(false)
  }, [])
  return (
    <li className="rounded-xl border border-line bg-panel px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="min-w-0 flex-1 basis-40">
          <span className="block font-bold">
            {townName(townId)} <span className="font-normal text-quiet">hotline</span>
          </span>
          <Hotline info={info} />
        </span>
        <Button
          disabled={!info}
          onClick={() => {
            setEditing(true)
          }}
        >
          <Phone size={18} aria-hidden="true" /> {info?.hotline ? 'Change' : 'Add'}
          <span className="sr-only"> the hotline of {townName(townId)}</span>
        </Button>
      </div>
      {info && <MoreNumbers townId={townId} info={info} />}
      {editing && info && <HotlineDialog townId={townId} contact={info} onClose={close} />}
    </li>
  )
}

export function Numbers() {
  const towns = useMyTowns()
  return (
    <>
      <p className="mb-3 text-soft">
        Citizens are shown the hotline first, above all when a report cannot be sent. The other
        numbers stand below it.
      </p>
      <ul className="space-y-3">
        {towns.map((townId) => (
          <TownNumbers key={townId} townId={townId} />
        ))}
      </ul>
    </>
  )
}
