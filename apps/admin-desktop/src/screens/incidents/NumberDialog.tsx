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
  onClose,
}: {
  incidentId: string
  phone: string | null
  onClose: () => void
}) {
  const [before] = useState(phone)
  const [typed, setTyped] = useState('')
  const isSomeoneElseFirst = phone !== before ? 'Somebody has just changed this number.' : null
  const { act, busy, isOver } = useWindow(onClose, isSomeoneElseFirst)
  if (isOver) return null
  const mobile = toMobile(typed)
  const missing =
    mobile === null
      ? 'Write an 11-digit mobile number, like 0917 123 4567.'
      : mobile === before && 'That is the number we have.'
  return (
    <Dialog title={before ? 'Correct their number' : 'Write down their number'} onClose={onClose}>
      {before && (
        <p className="tnum mb-3 text-soft">
          Now it is <strong className="text-ink">{phoneNumber(before)}</strong>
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
      {before && (
        <Button
          look="bare"
          className="mt-2 px-0"
          disabled={busy}
          onClick={() => {
            void act(() => setCallerNumber(incidentId, null), 'The wrong number is gone.')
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
