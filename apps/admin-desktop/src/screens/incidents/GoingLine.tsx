import { useNames } from '../../data/useLook'
import { useNow } from '../../data/useNow'
import { isLate, isWorking, type Team } from '../../lib/incidents'
import { teamNow } from '../../lib/words'

const SHOWN = 3

/** Who was sent and what they said, where nobody has to scroll for it. */
export function GoingLine({ teams }: { teams: Team[] }) {
  const names = useNames()
  const now = useNow()
  const going = teams.filter(isWorking)
  if (going.length === 0) return null
  return (
    <p aria-label="Who is going" role="group" className="text-[15px]">
      {going.slice(0, SHOWN).map((team, i) => (
        <span key={team.dispatchId}>
          {i > 0 && ' · '}
          <strong>{names.team(team)}</strong>{' '}
          <span
            className={
              isLate(team, now) || team.wentSilent ? 'font-semibold text-warn' : 'text-soft'
            }
          >
            {teamNow(team, now)}
          </span>
        </span>
      ))}
      {going.length > SHOWN && (
        <span className="text-soft"> · and {going.length - SHOWN} more</span>
      )}
    </p>
  )
}
