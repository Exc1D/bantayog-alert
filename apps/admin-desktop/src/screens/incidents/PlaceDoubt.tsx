import { useState } from 'react'
import { MapPin, MapPinOff } from 'lucide-react'
import { MAX_LANDMARK } from '@bantayog/shared-validators'
import { putPlaceBack, setPlace } from '../../data/actions'
import { DONE_STATUSES, type Incident, type Place } from '../../lib/incidents'
import { alreadyOver } from '../../lib/over'
import { outsideTown, townName } from '../../lib/scope'
import { PLACE_DOUBT } from '../../lib/words'
import { MapGuard } from '../../providers/ErrorBoundary'
import { Button, Dialog, DialogButtons, TextArea, Tick } from '../../ui/ui'
import { useNotices } from '../../ui/Notices'
import { useWindow } from '../../ui/useWindow'
import PlaceMap from './PlaceMap'

/** The place as it was when the window opened, to notice that someone else changed it. */
const placeKey = ({ place, doubt, landmark }: Incident) =>
  JSON.stringify([place?.lat, place?.lng, doubt, landmark])

const savedWords = (newPin: Place | undefined, doubt: unknown) =>
  newPin ? 'Place saved.' : `Words saved.${doubt ? ' The pin is still not sure.' : ''}`

export function SetPlaceDialog({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const [landmark, setLandmark] = useState(incident.landmark ?? '')
  const [place, setPlaceTo] = useState(incident.place)
  const [moved, setMoved] = useState(false)
  // Only a person says that the pin is right. A map moves by accident too.
  const [sure, setSure] = useState(!incident.doubt)
  const [asking, setAsking] = useState(false)
  const [before] = useState(placeKey(incident))
  const isMoved = placeKey(incident) !== before
  const over =
    alreadyOver(incident) ?? (isMoved ? 'The place was just changed. Look at it first.' : null)
  const { act, busy, isOver } = useWindow(onClose, over)
  const notices = useNotices()
  const move = (to: Place) => {
    setPlaceTo(to)
    setMoved(true)
    setSure(false)
  }
  const newPin = sure && place && (moved || incident.doubt) ? place : undefined
  const newWords = landmark.trim() !== (incident.landmark ?? '')
  const farOff = newPin && outsideTown(newPin, incident.townId)

  async function save() {
    let change = ''
    const { doubt } = incident
    const ok = await act(async () => {
      change = (await setPlace(incident.id, landmark, newPin)).eventId
    })
    if (!ok) return
    notices.done(savedWords(newPin, doubt), {
      label: 'Put it back',
      run: () => putPlaceBack(incident.id, change),
    })
  }

  if (isOver) return null
  if (asking && farOff) {
    return (
      <Dialog title="Is this place right?" onClose={onClose}>
        <p className="text-[17px]">
          It is <strong>{farOff}</strong>.
        </p>
        <p className="mt-2 text-soft">
          Teams will be sent there. The incident stays with {townName(incident.townId)}.
        </p>
        <DialogButtons>
          <Button
            look="warn"
            busy={busy}
            onClick={() => {
              void save()
            }}
          >
            Yes, save this place
          </Button>
          <Button
            look="act"
            onClick={() => {
              setAsking(false)
            }}
          >
            Go back to the map
          </Button>
        </DialogButtons>
      </Dialog>
    )
  }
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
      <div className="isolate h-[clamp(10rem,34dvh,16rem)] overflow-hidden rounded-lg border border-line">
        <MapGuard>
          <PlaceMap start={place} townId={incident.townId} onMove={move} />
        </MapGuard>
      </div>
      <DialogButtons
        confirm={
          <label
            htmlFor="pin-is-right"
            className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold"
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
        }
        missing={
          moved && !sure
            ? 'Tick the box if the pin is right. If not, the pin stays where it was.'
            : !newPin && !newWords && 'Write what is near them, or move the map.'
        }
      >
        <Button onClick={onClose}>Go back</Button>
        <Button
          look="act"
          busy={busy}
          disabled={!newPin && !newWords}
          onClick={() => {
            if (farOff) setAsking(true)
            else void save()
          }}
        >
          {newPin ? 'Save this place' : 'Save the words only'}
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/**
 * A team sent to the caller's pin goes to the caller, not to the people. Says so
 * before anyone is chosen, and never stands in the way of sending.
 */
export function PlaceDoubt({
  incident,
  askTown,
  onSet,
}: {
  incident: Pick<Incident, 'doubt'> & { status?: string }
  /** For an agency, which asks the town instead of the caller. */
  askTown?: string
  onSet?: () => void
}) {
  if (!incident.doubt || DONE_STATUSES.includes(incident.status ?? '')) return null
  const callWhom = askTown
    ? `Call ${askTown}`
    : incident.doubt === 'disputed'
      ? 'Call each caller below'
      : 'Call the citizen'
  return (
    <section
      aria-label="Place not sure"
      className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-warn bg-warn/10 px-4 py-3"
    >
      <MapPinOff size={24} className="shrink-0 text-warn" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-[17px] font-bold text-warn">The pin may be wrong</p>
        <p className="text-[15px]">
          {PLACE_DOUBT[incident.doubt]} {callWhom} and ask where they are.
        </p>
      </div>
      {onSet && (
        <Button look="warn" onClick={onSet}>
          <MapPin size={18} aria-hidden="true" /> Set the place
        </Button>
      )}
    </section>
  )
}
