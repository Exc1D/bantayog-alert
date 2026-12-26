import { lazy, Suspense, useState } from 'react'
import { MapPin, MapPinOff } from 'lucide-react'
import { MAX_LANDMARK } from '@bantayog/shared-validators'
import { putPlaceBack, setPlace } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { DONE_STATUSES, isWorking, type Incident, type Place } from '../../lib/incidents'
import { outsideTown, townName } from '../../lib/scope'
import { PLACE_DOUBT } from '../../lib/words'
import { Button, Dialog, DialogButtons, TextArea, Tick } from '../../ui/ui'
import { useAction, useNotices } from '../../ui/Notices'

const PlaceMap = lazy(() => import('./PlaceMap'))

type Placed = Pick<Incident, 'id' | 'townId' | 'place' | 'doubt' | 'landmark'>

function savedWords(change: { newPin?: Place | undefined; going: boolean; doubt: unknown }) {
  const { newPin, going, doubt } = change
  if (newPin) {
    return `Place saved.${going ? ' Call the team that is going, their map may show the old place.' : ''}`
  }
  return [
    'Words saved.',
    doubt && 'The pin is still not sure.',
    going && 'Call the team that is going.',
  ]
    .filter(Boolean)
    .join(' ')
}

function SetPlaceDialog({ incident, onClose }: { incident: Placed; onClose: () => void }) {
  const { teamsOn } = useLive()
  const [landmark, setLandmark] = useState(incident.landmark ?? '')
  const [place, setPlaceTo] = useState(incident.place)
  const [moved, setMoved] = useState(false)
  // Only a person says that the pin is right. A map moves by accident too.
  const [sure, setSure] = useState(!incident.doubt)
  const [asking, setAsking] = useState(false)
  const [busy, run] = useAction()
  const notices = useNotices()
  const move = (to: Place) => {
    setPlaceTo(to)
    setMoved(true)
    setSure(false)
  }
  const going = teamsOn(incident.id).some(isWorking)
  const newPin = sure && place && (moved || incident.doubt) ? place : undefined
  const newWords = landmark.trim() !== (incident.landmark ?? '')
  const farOff = newPin && outsideTown(newPin, incident.townId)

  async function save() {
    let change = ''
    const ok = await run(async () => {
      change = (await setPlace(incident.id, landmark, newPin)).eventId
    })
    if (!ok) return
    notices.done(savedWords({ newPin, going, doubt: incident.doubt }), {
      label: 'Put it back',
      run: () => putPlaceBack(incident.id, change),
    })
    onClose()
  }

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
        <Suspense>
          <PlaceMap start={place} townId={incident.townId} onMove={move} />
        </Suspense>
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
