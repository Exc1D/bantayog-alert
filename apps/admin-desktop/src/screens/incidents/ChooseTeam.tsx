import { useEffect, useMemo, useState, type FocusEvent } from 'react'
import { Link } from 'react-router-dom'
import { PhoneCall } from 'lucide-react'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { useTeamsSentTo, useWhereabouts } from '../../data/useIncident'
import { rankChoices, safeToSuggest, type Choice, type Incident } from '../../lib/incidents'
import { townName, type Scope } from '../../lib/scope'
import { distance, teamStatus } from '../../lib/words'
import { Button, Tag, Tick } from '../../ui/ui'

const SHOWN = 3
const SETTLE_MS = 1_500

/** Who can go, best first, with their distance if their phone shares it. */
export function useChoices(
  incident: Pick<Incident, 'type' | 'id' | 'place' | 'doubt' | 'townId'>,
): {
  choices: Choice[]
  names: (uids: string[]) => string
} {
  const { responders, teams, agencies, responder } = useLive()
  const now = useNow(60_000)
  const free = useMemo(
    () => responders.filter((r) => r.active && r.availability === 'available').map((r) => r.uid),
    [responders],
  )
  const places = useWhereabouts(free, Math.floor(now / 60_000))
  // Also those who were replaced, so someone who went silent is not suggested again.
  const before = useTeamsSentTo(incident.id)
  const choices = useMemo(
    () =>
      rankChoices({
        ...{ incident, responders, agencies, places, now },
        teams: [...teams, ...before],
      }),
    [incident, responders, teams, before, agencies, places, now],
  )
  return {
    choices,
    names: (uids) => uids.map((uid) => responder(uid)?.name ?? 'Responder').join(' and '),
  }
}

/** Why this person is first, so nobody has to trust the app blindly. */
function reasonFor({ nearest, code, fits, before }: Choice, level: Scope['level']) {
  if (before) return null
  if (nearest) return 'Nearest'
  if (level === 'agency') return null
  if (level === 'town' && code === 'MDRRMO') return 'Your own team'
  return fits ? 'Right agency for this' : null
}

function ChoiceRow({
  choice,
  picked,
  reason,
  one,
  onToggle,
}: {
  choice: Choice
  picked: boolean
  reason: string | null
  one: boolean
  onToggle: () => void
}) {
  const { responder, code, km, before, local } = choice
  const where = local
    ? 'distance not known'
    : `from ${townName(responder.townId)}, distance not known`
  return (
    <label
      className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${picked ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
    >
      <Tick type={one ? 'radio' : 'checkbox'} checked={picked} onChange={onToggle} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{responder.name}</span>
        <span className="block text-[14px] text-soft">
          {code} · {km === undefined ? where : `${distance(km)} away`}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {reason && <Tag tone="good">{reason}</Tag>}
        {before && <Tag tone="warn">{teamStatus(before)}</Tag>}
        {!responder.canReceiveAlerts && (
          <Tag tone="warn">
            <PhoneCall size={13} aria-hidden="true" /> Call them too
          </Tag>
        )}
      </span>
    </label>
  )
}

/**
 * The best choice changes while distances and answers arrive. The list may not
 * move under a finger, so it keeps its order while it is pointed at or has the
 * focus. Whoever is new comes last.
 */
function useSteady(choices: Choice[]) {
  const [held, setHeld] = useState<string[] | null>(null)
  const steady = () => {
    if (!held) return choices
    const at = ({ responder }: Choice) => {
      const place = held.indexOf(responder.uid)
      return place === -1 ? held.length : place
    }
    return [...choices].sort((a, b) => at(a) - at(b))
  }
  const hold = () => {
    setHeld((before) => before ?? choices.map(({ responder }) => responder.uid))
  }
  return {
    steady: steady(),
    handlers: {
      onPointerEnter: hold,
      onFocus: hold,
      onPointerLeave: ({ currentTarget }: { currentTarget: Element }) => {
        if (!currentTarget.contains(document.activeElement)) setHeld(null)
      },
      onBlur: ({ currentTarget, relatedTarget }: FocusEvent) => {
        if (!currentTarget.contains(relatedTarget)) setHeld(null)
      },
    },
  }
}

export function ChooseTeam({
  choices,
  picked,
  onPick,
  one = false,
}: {
  choices: Choice[]
  picked: string[]
  onPick: (uids: string[]) => void
  one?: boolean
}) {
  const { scope } = useLive()
  const [all, setAll] = useState(false)
  const { steady, handlers } = useSteady(choices)
  if (choices.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line p-4">
        <p className="font-semibold">Nobody is free right now.</p>
        <p className="mt-1 text-[14px] text-soft">
          Ask an agency below, or{' '}
          <Link to="/responders" className="font-semibold text-info underline">
            put someone on duty
          </Link>
          .
        </p>
      </div>
    )
  }
  const shown = all ? steady : steady.slice(0, SHOWN)
  const toggle = (uid: string) => {
    if (one) onPick([uid])
    else onPick(picked.includes(uid) ? picked.filter((id) => id !== uid) : [...picked, uid])
  }
  return (
    <fieldset {...handlers}>
      <legend className="sr-only">{one ? 'Choose one person' : 'Choose who goes'}</legend>
      <div className="space-y-2">
        {shown.map((choice) => (
          <ChoiceRow
            key={choice.responder.uid}
            choice={choice}
            one={one}
            reason={choice === choices[0] ? reasonFor(choice, scope.level) : null}
            picked={picked.includes(choice.responder.uid)}
            onToggle={() => {
              toggle(choice.responder.uid)
            }}
          />
        ))}
      </div>
      {!all && choices.length > SHOWN && (
        <Button
          look="bare"
          className="mt-1 w-full"
          onClick={() => {
            setAll(true)
          }}
        >
          Show {choices.length - SHOWN} more
        </Button>
      )}
    </fieldset>
  )
}

/** What is ticked, starting from the first choice when it is safe, and never holding someone who left. */
export function usePicked(choices: Choice[]): [string[], (uids: string[]) => void] {
  const [touched, setTouched] = useState<string[] | null>(null)
  const [settled, setSettled] = useState<string>()
  const here = (uid: string | undefined) => choices.some((c) => c.responder.uid === uid)
  const start = here(settled) ? settled : safeToSuggest(choices)

  // Distances arrive a moment after the names. After that the tick stays on the
  // same person, so the send button never changes under someone's finger.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(start)
    }, SETTLE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [start])

  return [(touched ?? (start ? [start] : [])).filter(here), setTouched]
}
