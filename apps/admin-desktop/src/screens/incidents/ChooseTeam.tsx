import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PhoneCall } from 'lucide-react'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { useWhereabouts } from '../../data/useIncident'
import { rankChoices, type Choice, type Incident } from '../../lib/incidents'
import { distance, teamStatus } from '../../lib/words'
import { Button, Tag, Tick } from '../../ui/ui'

const SHOWN = 3
const SETTLE_MS = 1_500

/** Who can go, best first, with their distance if their phone shares it. */
export function useChoices(incident: Pick<Incident, 'type' | 'id' | 'place'>): {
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
  const choices = useMemo(
    () => rankChoices({ incident, responders, teams, agencies, places, now }),
    [incident, responders, teams, agencies, places, now],
  )
  return {
    choices,
    names: (uids) => uids.map((uid) => responder(uid)?.name ?? 'Responder').join(' and '),
  }
}

function ChoiceRow({
  choice,
  picked,
  best,
  one,
  onToggle,
}: {
  choice: Choice
  picked: boolean
  best: boolean
  one: boolean
  onToggle: () => void
}) {
  const { responder, code, km, before } = choice
  return (
    <label
      className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 ${picked ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
    >
      <Tick type={one ? 'radio' : 'checkbox'} checked={picked} onChange={onToggle} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{responder.name}</span>
        <span className="block text-[14px] text-soft">
          {code} · {km === undefined ? 'distance not known' : `${distance(km)} away`}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        {best && <Tag tone="good">Best match</Tag>}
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
  const [all, setAll] = useState(false)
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
  const shown = all ? choices : choices.slice(0, SHOWN)
  const toggle = (uid: string) => {
    if (one) onPick([uid])
    else onPick(picked.includes(uid) ? picked.filter((id) => id !== uid) : [...picked, uid])
  }
  return (
    <fieldset>
      <legend className="sr-only">{one ? 'Choose one person' : 'Choose who goes'}</legend>
      <div className="space-y-2">
        {shown.map((choice, i) => (
          <ChoiceRow
            key={choice.responder.uid}
            choice={choice}
            one={one}
            best={i === 0 && choice.fits && !choice.before}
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

/** What is ticked, starting from the best match and never holding someone who left. */
export function usePicked(choices: Choice[]): [string[], (uids: string[]) => void] {
  const [touched, setTouched] = useState<string[] | null>(null)
  const [settled, setSettled] = useState<string>()
  const here = (uid: string | undefined) => choices.some((c) => c.responder.uid === uid)
  const top = choices[0]
  const best = top && !top.before ? top.responder.uid : undefined
  const start = here(settled) ? settled : best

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
