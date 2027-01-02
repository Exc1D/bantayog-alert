import { useState } from 'react'
import { setCallerNumber } from '../../data/actions'
import { phoneNumber } from '../../lib/words'
import { Button, Dialog, DialogButtons, Field } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'
import { toMobile } from '../people/person'

/** One wrong digit, and nobody can call them. */
export function NumberDialog({
  incidentId,
  phone,
  before,
  onClose,
}: {
  incidentId: string
  phone: string | null
  /** The numbers that were there before this one, newest first. */
  before: string[]
  onClose: () => void
}) {
  const [opened] = useState(phone)
  const [typed, setTyped] = useState('')
  const isSomeoneElseFirst = phone !== opened ? 'Somebody has just changed this number.' : null
  const { act, busy, isOver } = useWindow(onClose, isSomeoneElseFirst)
  if (isOver) return null
  const mobile = toMobile(typed)
  const missing =
    mobile === null
      ? 'Write an 11-digit mobile number, like 0917 123 4567.'
      : mobile === opened && 'That is the number we have.'
  return (
    <Dialog title={opened ? 'Correct their number' : 'Write down their number'} onClose={onClose}>
      {opened && (
        <p className="tnum mb-3 text-soft">
          Now it is <strong className="text-ink">{phoneNumber(opened)}</strong>
        </p>
      )}
      <Field
        label="Their mobile number"
        hint="Whoever is going to them gets it too."
        type="tel"
        autoComplete="off"
        placeholder="0917 123 4567"
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value)
        }}
      />
      {opened &&
        before.map((number) => (
          <Button
            key={number}
            look="bare"
            className="mt-2 mr-5 px-0"
            disabled={busy}
            onClick={() => {
              void act(() => setCallerNumber(incidentId, number), 'The number is back.')
            }}
          >
            Put {phoneNumber(number)} back
          </Button>
        ))}
      {opened && (
        <Button
          look="bare"
          className="mt-2 px-0"
          disabled={busy}
          onClick={() => {
            void act(
              () => setCallerNumber(incidentId, null),
              'The number is taken out. You can put it back.',
            )
          }}
        >
          It is a stranger’s number. Take it out
        </Button>
      )}
      <DialogButtons missing={missing}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={missing !== false}
          onClick={() => {
            void act(() => setCallerNumber(incidentId, mobile), 'The number is saved.')
          }}
        >
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
