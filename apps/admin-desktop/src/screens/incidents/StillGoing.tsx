import { useState } from 'react'
import { CircleCheck, CircleDot } from 'lucide-react'
import { useNow } from '../../data/useNow'
import { stageOf, type Incident, type Team } from '../../lib/incidents'
import { saysNow, stillGoingLine } from '../../lib/says-now'
import { Button } from '../../ui/ui'

/** One line on the card: what the people there answered. */
export function StillGoingLine({ incident }: { incident: Incident }) {
  const now = useNow(60_000)
  const says = saysNow(incident)
  if (!says || !incident.stillGoing) return null
  const Icon = says === 'over' ? CircleCheck : CircleDot
  return (
    <span
      className={`flex items-center gap-1.5 text-[14px] font-semibold ${says === 'over' ? 'text-good' : 'text-soft'}`}
    >
      <Icon size={15} className="shrink-0" aria-hidden="true" />
      {stillGoingLine(incident.stillGoing, now)}
    </span>
  )
}

/** A neighbor can be wrong, so somebody here decides. */
export function StillGoingBox({
  incident,
  teams,
  onClose,
}: {
  incident: Incident
  teams: Team[]
  onClose: () => void
}) {
  const says = saysNow(incident)
  if (!says) return null
  const stage = stageOf(incident, teams)
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3"
    >
      <div className="min-w-0 flex-1 basis-60">
        <StillGoingLine incident={incident} />
        {says === 'over' && stage === 'check' && (
          <p className="text-[14px] text-soft">Say first if it was real. Then you can close it.</p>
        )}
      </div>
      {says === 'over' && stage === 'send' && <Button onClick={onClose}>Close it</Button>}
    </div>
  )
}

type Says = NonNullable<ReturnType<typeof saysNow>>
const WORDS: Record<Says, string> = { over: 'Over, they say', still: 'Still happening' }

/** After everybody was asked: one press shows only what is over, or only what still happens. */
export function useStillGoing(shown: Incident[]) {
  const [chosen, setChosen] = useState<Says | null>(null)
  const counts = { over: 0, still: 0 }
  for (const incident of shown) {
    const says = saysNow(incident)
    if (says) counts[says] += 1
  }
  const only = chosen && counts[chosen] > 0 ? chosen : null
  const buttons = counts.over + counts.still > 0 && (
    <div role="group" aria-label="What people say now" className="mb-4 flex flex-wrap gap-2">
      {(['over', 'still'] as const)
        .filter((says) => counts[says] > 0)
        .map((says) => (
          <Button
            key={says}
            aria-pressed={only === says}
            className={`flex-1 ${only === says ? '!border-info !bg-info/15' : ''}`}
            onClick={() => {
              setChosen(only === says ? null : says)
            }}
          >
            {WORDS[says]}: {counts[says]}
          </Button>
        ))}
    </div>
  )
  return { some: only ? shown.filter((one) => saysNow(one) === only) : shown, buttons }
}
