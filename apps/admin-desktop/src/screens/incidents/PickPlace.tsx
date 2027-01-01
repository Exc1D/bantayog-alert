import { useEffect, useRef } from 'react'
import type { Place } from '../../lib/incidents'
import { outsideTown } from '../../lib/scope'
import { MapGuard } from '../../providers/ErrorBoundary'
import PlaceMap from './PlaceMap'

/** A map in a form. Says so when the pin may be in another town. */
export function PickPlace({
  townId,
  start,
  place,
  onMove,
}: {
  townId: string
  /** Where it was before. Without it, the map starts in the middle of the town. */
  start?: Place | undefined
  place: Place | undefined
  onMove: (place: Place) => void
}) {
  const farOff = place && outsideTown(place, townId)
  const box = useRef<HTMLDivElement>(null)
  const hadPlace = useRef(place !== undefined)
  useEffect(() => {
    // It opens under a tick box at the end of a form, where nobody would see it.
    if (!hadPlace.current) box.current?.scrollIntoView({ block: 'center' })
  }, [])
  return (
    <div ref={box}>
      <p className="mb-1.5 text-[14px] text-soft">
        Move the map until the pin stands on the place.
      </p>
      <div className="isolate h-56 overflow-hidden rounded-lg border border-line">
        <MapGuard>
          <PlaceMap key={townId} start={start} townId={townId} onMove={onMove} />
        </MapGuard>
      </div>
      {farOff && <p className="mt-1 text-[14px] font-semibold text-warn">It is {farOff}.</p>}
    </div>
  )
}
