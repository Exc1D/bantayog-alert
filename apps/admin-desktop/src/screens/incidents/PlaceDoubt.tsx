import { lazy, Suspense, useState } from 'react'
import { MapPin, MapPinOff } from 'lucide-react'
import { MAX_LANDMARK } from '@bantayog/shared-validators'
import { setPlace } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { DONE_STATUSES, isWorking, type Incident, type Place } from '../../lib/incidents'
import { PLACE_DOUBT } from '../../lib/words'
import { Button, Dialog, DialogButtons, TextArea, Tick } from '../../ui/ui'
import { useAction } from '../../ui/Notices'

const PlaceMap = lazy(() => import('./PlaceMap'))

type Placed = Pick<Incident, 'id' | 'townId' | 'place' | 'doubt' | 'landmark'>

function SetPlaceDialog({ incident, onClose }: { incident: Placed; onClose: () => void }) {
  const { teamsOn } = useLive()
  const [landmark, setLandmark] = useState(incident.landmark ?? '')
  const [place, setPlaceTo] = useState(incident.place)
  // A pin in doubt is only right once a person says so, or moves it.
  const [sure, setSure] = useState(!incident.doubt)
  const [busy, run] = useAction()
  const move = (to: Place) => {
    setPlaceTo(to)
    setSure(true)
  }
  const going = teamsOn(incident.id).some(isWorking)
  const nothingNew = !sure && landmark.trim() === (incident.landmark ?? '')
  const saved = sure
    ? `Place saved.${going ? ' Call the team that is going, their map may show the old place.' : ''}`
    : `Words saved. The pin is still not sure.${going ? ' Call the team that is going and tell them.' : ''}`
  return (
    <Dialog title="Where are they?" onClose={onClose}>
      <TextArea
        label="What is near them?"
        hint="Everyone who is sent will read this."
        placeholder="Across from the Shell station, Purok 3"
        rows={2}
        maxLength={MAX_LANDMARK}
        value={landmark}
        onChange={(e) => {
          setLandmark(e.target.value)
        }}
      />
      <p className="mb-1.5 mt-4 font-semibold">Move the map until the pin stands on the place.</p>
      <div className="h-64 overflow-hidden rounded-lg border border-line">
        <Suspense>
          <PlaceMap start={incident.place} townId={incident.townId} onMove={move} />
        </Suspense>
      </div>
      <label
        htmlFor="pin-is-right"
        className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 font-semibold"
      >
        <Tick
          id="pin-is-right"
          type="checkbox"
          checked={sure}
          onChange={() => {
            setSure(!sure)
          }}
        />
        The pin is on the right place
      </label>
      <DialogButtons missing={nothingNew && 'Write what is near them, or move the map.'}>
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={nothingNew}
          onClick={() => {
            void run(() => setPlace(incident.id, landmark, sure ? place : undefined), saved).then(
              (ok) => {
                if (ok) onClose()
              },
            )
          }}
        >
          {sure ? 'Save this place' : 'Save the words only'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

export function SetPlace({
  incident,
  label,
  look = 'plain',
}: {
  incident: Placed
  label: string
  look?: 'plain' | 'warn'
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        look={look}
        onClick={() => {
          setOpen(true)
        }}
      >
        <MapPin size={18} aria-hidden="true" /> {label}
      </Button>
      {open && (
        <SetPlaceDialog
          incident={incident}
          onClose={() => {
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

/**
 * A team sent to the caller's pin goes to the caller, not to the people. Says so
 * before anyone is chosen, and never stands in the way of sending.
 */
export function PlaceDoubt({
  incident,
  askTown,
}: {
  incident: Placed & { status?: string }
  /** For an agency, which asks the town instead of the caller. */
  askTown?: string
}) {
  if (!incident.doubt || DONE_STATUSES.includes(incident.status ?? '')) return null
  return (
    <section
      aria-label="Place not sure"
      className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-warn bg-warn/10 px-4 py-3"
    >
      <MapPinOff size={24} className="shrink-0 text-warn" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-[17px] font-bold text-warn">The pin may be wrong</p>
        <p className="text-[15px]">
          {PLACE_DOUBT[incident.doubt]} Call {askTown ?? 'the citizen'} and ask where they are.
        </p>
      </div>
      {!askTown && <SetPlace incident={incident} label="Set the place" look="warn" />}
    </section>
  )
}
