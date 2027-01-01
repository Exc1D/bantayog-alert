import { patchesOf, type DrillId } from '../practice/patches'
import { PATCHES } from '../practice/patch-art'
import { RIDES, type RideId } from './rides'

const NEXT_STICKER = 11

/** Their ride, with what they earned in practice stuck on its side. */
export function Ride({ ride, className }: { ride: RideId; className?: string | undefined }) {
  const { Art, stickers } = RIDES[ride]
  const [x, y] = stickers
  return (
    <svg viewBox="0 0 120 70" aria-hidden="true" className={className}>
      <Art />
      {(Object.keys(patchesOf()) as DrillId[]).map((id, i) => {
        const Patch = PATCHES[id]
        return (
          <g
            key={id}
            transform={`translate(${String(x + i * NEXT_STICKER)} ${String(y)}) scale(.16)`}
          >
            <Patch />
          </g>
        )
      })}
    </svg>
  )
}
