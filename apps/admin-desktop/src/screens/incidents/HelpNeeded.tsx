import { useState } from 'react'
import { MessageCircle, Phone } from 'lucide-react'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { helpLine, helpNeeded, showingOf, type HelpNeeded } from '../../lib/help-needed'
import { stageOf, type Incident, type Team } from '../../lib/incidents'
import { Button } from '../../ui/ui'

/** One line on the card: what the people there answered, or that they did not. */
export function HelpNeededLine({ incident }: { incident: Incident }) {
  const now = useNow(60_000)
  const says = helpNeeded(incident)
  if (!says) return null
  return (
    <span
      className={`flex items-start gap-1.5 text-[14px] font-semibold ${says === 'needed' ? 'text-ink' : 'text-soft'}`}
    >
      <MessageCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      {helpLine(incident, now)}
    </span>
  )
}

/** A neighbor can be wrong, so somebody here decides. */
export function HelpNeededBox({
  incident,
  teams,
  onCall,
  onClose,
}: {
  incident: Incident
  teams: Team[]
  onCall: () => void
  onClose: () => void
}) {
  const { scope } = useLive()
  const says = helpNeeded(incident)
  if (!says) return null
  const stage = stageOf(incident, teams)
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3"
    >
      <div className="min-w-0 flex-1 basis-60">
        <HelpNeededLine incident={incident} />
      </div>
      {scope.level !== 'agency' && (
        <Button onClick={onCall}>
          <Phone size={18} aria-hidden="true" /> Call and write it down
        </Button>
      )}
      {says === 'over' && (stage === 'check' || stage === 'send') && (
        <Button onClick={onClose}>
          {stage === 'check' ? 'It was real. Close it' : 'Close it'}
        </Button>
      )}
    </div>
  )
}

/** A call comes first. Nobody has to write to everybody before what was said can be kept. */
export function WriteDownCall({
  incident,
  teams,
  onCall,
}: {
  incident: Incident
  teams: Team[]
  onCall: () => void
}) {
  const stage = stageOf(incident, teams)
  const isWaiting = stage === 'check' || stage === 'send'
  if (!isWaiting || incident.isFromTeam || helpNeeded(incident)) return null
  return <Button onClick={onCall}>Write down what they said</Button>
}

const WORDS: [HelpNeeded, string][] = [
  ['needed', 'Still need help'],
  ['unclear', 'No clear answer'],
  ['over', 'Need no help'],
]

/** After everybody was asked: one press shows who needs help, whom to call, or what is over. */
export function useHelpNeeded(shown: Incident[]) {
  const [chosen, setChosen] = useState<HelpNeeded | null>(null)
  const counts = { needed: 0, unclear: 0, over: 0 }
  for (const incident of shown) {
    const says = helpNeeded(incident)
    if (says) counts[says] += 1
  }
  const only = chosen && counts[chosen] > 0 ? chosen : null
  const some = only ? shown.filter((one) => helpNeeded(one) === only) : shown
  const buttons = counts.needed + counts.unclear + counts.over > 0 && (
    <div role="group" aria-label="Who still needs help" className="mb-4 space-y-2">
      <div className="flex flex-wrap gap-2">
        {WORDS.filter(([says]) => counts[says] > 0).map(([says, words]) => (
          <Button
            key={says}
            aria-pressed={only === says}
            className={`flex-1 ${only === says ? '!border-info !bg-info/15' : ''}`}
            onClick={() => {
              setChosen(only === says ? null : says)
            }}
          >
            {words}: {counts[says]}
          </Button>
        ))}
      </div>
      {only && (
        <p role="status" className="flex flex-wrap items-center gap-x-3">
          {showingOf(some.length, shown.length)}
          <button
            type="button"
            className="min-h-11 font-semibold text-info underline"
            onClick={() => {
              setChosen(null)
            }}
          >
            Show all
          </button>
        </p>
      )}
    </div>
  )
  return { some, buttons }
}
