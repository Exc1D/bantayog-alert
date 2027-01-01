import { useState } from 'react'
import { correctIncident } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { isWorking, type Incident } from '../../lib/incidents'
import { DANGER_OPTIONS, KIND_OPTIONS, toDanger, toKind } from '../../lib/kinds'
import { alreadyOver } from '../../lib/over'
import { Button, Dialog, DialogButtons, Select } from '../../ui/ui'
import { useWindow } from '../../ui/useWindow'

/** The caller said flood, and it is a landslide. */
export function CorrectDialog({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const { around } = useLive()
  const [kind, setKind] = useState(toKind(incident.type) ?? 'other')
  const [danger, setDanger] = useState(incident.severity)
  const { act, busy, isOver } = useWindow(onClose, alreadyOver(incident))
  if (isOver) return null
  const isSame = kind === incident.type && danger === incident.severity
  const isSomeoneGoing = around(incident.id).teams.some(isWorking)
  return (
    <Dialog title="What is it really?" onClose={onClose}>
      <div className="space-y-4">
        <Select
          label="What happened?"
          value={kind}
          onChange={(value) => {
            setKind(toKind(value) ?? kind)
          }}
          options={KIND_OPTIONS}
        />
        <Select
          label="How bad is it?"
          value={danger}
          onChange={(value) => {
            setDanger(toDanger(value) ?? danger)
          }}
          options={DANGER_OPTIONS}
        />
        {isSomeoneGoing && (
          <p className="text-[14px] text-soft">Whoever is going gets a message about it.</p>
        )}
      </div>
      <DialogButtons missing={isSame && 'Nothing is different yet.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={isSame}
          onClick={() => {
            void act(() => correctIncident(incident.id, kind, danger), 'Corrected.')
          }}
        >
          Save
        </Button>
      </DialogButtons>
    </Dialog>
  )
}
