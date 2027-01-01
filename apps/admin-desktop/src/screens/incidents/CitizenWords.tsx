import { useTalk } from '../../data/useTalk'
import type { Incident } from '../../lib/incidents'

type Written = Pick<Incident, 'townId' | 'citizen'>

function NewestOf({ id, townId, clamped }: { id: string; townId: string; clamped: boolean }) {
  const words = useTalk({ id, townId })?.unread.at(-1)?.words
  if (!words) return null
  return (
    <span className={clamped ? 'line-clamp-2 break-words' : 'block break-words'}>“{words}”</span>
  )
}

/** What the people who wrote say, and nobody here has read. It may be the worst news there is. */
export function CitizenWords({
  incident: { townId, citizen },
  clamped = true,
}: {
  incident: Written
  /** Two lines on a card. All of it where somebody is about to decide. */
  clamped?: boolean
}) {
  return (citizen?.from ?? []).map((id) => (
    <NewestOf key={id} id={id} townId={townId} clamped={clamped} />
  ))
}

/** Before an incident is ended: somebody there said something that nobody has read. */
export function UnreadWords({ incident }: { incident: Written }) {
  if (!incident.citizen) return null
  return (
    <div role="status" className="mb-3 rounded-lg border border-warn bg-warn/10 px-3 py-2">
      <p className="font-semibold text-warn">The citizen wrote, and nobody has read it yet:</p>
      <CitizenWords incident={incident} clamped={false} />
    </div>
  )
}
