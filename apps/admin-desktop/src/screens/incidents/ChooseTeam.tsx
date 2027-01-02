import { useId, useMemo, useState, type FocusEvent } from 'react'
import { Link } from 'react-router-dom'
import { Ban, PhoneCall } from 'lucide-react'
import { roadsNearWay } from '@bantayog/shared-validators'
import { useClosedRoads } from '../../data/useClosedRoads'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { useTeamsSentTo, useWhereabouts } from '../../data/useIncident'
import {
  canBeSent,
  cryOf,
  rankChoices,
  type Choice,
  type Incident,
  type Place,
} from '../../lib/incidents'
import { roadOnWay } from '../../lib/roads'
import { townName, TOWNS, type Scope } from '../../lib/scope'
import { SKILL } from '../../lib/skills'
import { distance, teamStatus } from '../../lib/words'
import { Button, Tag, Tick } from '../../ui/ui'
import { usePaused } from '../../ui/usePaused'
import { CallResponder } from './CallResponder'

/** A team from Labo drives through two other towns. */
const EVERY_TOWN = TOWNS.map(({ id }) => id)
const SHOWN = 3
/** A finger that is already on its way down. */
const MOVED_MS = 500
const NOWHERE = new Map<string, Place>()

/**
 * Who can go, best first, with their distance if their phone shares it. `need` is
 * what a team that is there already asked for.
 */
export function useChoices(
  incident: Pick<Incident, 'type' | 'id' | 'place' | 'doubt' | 'townId' | 'partial'>,
  need?: string,
): {
  choices: Choice[]
  /** False while something is still coming that can change the order. */
  located: boolean
  names: (uids: string[]) => string
} {
  const { responders, teams, agencies, responder } = useLive()
  const now = useNow(60_000)
  const free = useMemo(() => responders.filter(canBeSent).map((r) => r.uid), [responders])
  const places = useWhereabouts(free, Math.floor(now / 60_000))
  // Also those who were replaced, so someone who went silent is not suggested again.
  const before = useTeamsSentTo(incident.id)
  const roads = useClosedRoads(EVERY_TOWN)
  const ranked = useMemo(
    () =>
      rankChoices({
        ...{ incident, responders, agencies, now, need },
        places: places ?? NOWHERE,
        teams: [...teams, ...before],
      }),
    [incident, responders, teams, before, agencies, places, now, need],
  )
  const { place } = incident
  const choices = useMemo(
    () =>
      ranked.map((choice): Choice => {
        const from = places?.get(choice.responder.uid)
        const near = place ? roadsNearWay(roads, from ?? place, place) : []
        if (near.length === 0) return choice
        const names = near.map((road) => roadOnWay(road, now))
        return { ...choice, closedRoads: { near: from ? 'way' : 'place', names } }
      }),
    [ranked, roads, places, place, now],
  )
  return {
    choices,
    // A half-loaded report has no place yet. That is not the same as having none.
    located: !incident.partial && agencies.size > 0 && (places !== undefined || !incident.place),
    names: (uids) => uids.map((uid) => responder(uid)?.name ?? 'Responder').join(' and '),
  }
}

/** Why this person is first, so nobody has to trust the app blindly. */
function reasonFor({ nearest, code, fits, canDoIt, before }: Choice, level: Scope['level']) {
  if (before) return null
  if (nearest) return 'Nearest'
  if (canDoIt) return 'Can do what is needed'
  if (level === 'agency') return null
  if (level === 'town' && code === 'MDRRMO') return 'Your own team'
  return fits ? 'Right agency for this' : null
}

function ChoiceTags({
  choice: { responder, before },
  reason,
  gone,
}: {
  choice: Choice
  reason: string | null
  gone: boolean
}) {
  return (
    <span className="flex min-w-0 flex-col items-end gap-1 max-sm:ml-9 max-sm:items-start">
      {gone && <Tag>No longer free</Tag>}
      {reason && <Tag tone="good">{reason}</Tag>}
      {before && <Tag tone="warn">{teamStatus(before)}</Tag>}
      {!responder.canReceiveAlerts && (
        <Tag tone="warn">
          <PhoneCall size={13} aria-hidden="true" />{' '}
          {responder.isNew ? 'Never used the app. Call them' : 'Call them too'}
        </Tag>
      )}
    </span>
  )
}

/** An agency, what they can do, and how far. */
function whereLine(
  { responder, code, km, local }: Choice,
  { located, allFar }: { located: boolean; allFar: boolean },
): string {
  const skills = responder.skills.map((skill) => SKILL[skill].short)
  if (km !== undefined) return [code, ...skills, `${distance(km)} away`].join(' · ')
  const missing = located ? 'distance not known' : 'Getting the distance…'
  const from = !local && `from ${townName(responder.townId)}`
  return [code, ...skills, from, !allFar && missing].filter(Boolean).join(' · ')
}

function RoadsToAsk({ near, names }: NonNullable<Choice['closedRoads']>) {
  return (
    <span className="block text-[14px] font-semibold text-warn">
      <Ban size={14} aria-hidden="true" className="mr-1 inline align-[-2px]" />
      {near === 'way' ? 'Near the way' : 'Near the place'}: {names.join(', ')}
    </span>
  )
}

function ChoiceRow({
  choice,
  picked,
  reason,
  one,
  gone,
  located,
  allFar,
  onToggle,
}: {
  choice: Choice
  picked: boolean
  reason: string | null
  one: boolean
  gone: boolean
  located: boolean
  /** Nobody's distance is known. It is said once, above the list. */
  allFar: boolean
  onToggle: () => void
}) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className={`flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 ${gone ? 'border-line text-quiet' : 'cursor-pointer'} ${picked ? 'border-info bg-info/10' : 'border-line hover:bg-raised'}`}
    >
      <Tick
        id={id}
        type={one ? 'radio' : 'checkbox'}
        checked={picked}
        disabled={gone}
        onChange={onToggle}
      />
      <span className="min-w-0 flex-1 basis-40">
        <span className="block truncate font-semibold">{choice.responder.name}</span>
        <span className="block text-[14px] text-soft">
          {whereLine(choice, { located, allFar })}
        </span>
        {choice.closedRoads && <RoadsToAsk {...choice.closedRoads} />}
      </span>
      <ChoiceTags choice={choice} reason={reason} gone={gone} />
    </label>
  )
}

/**
 * The best choice changes while distances and answers arrive. The list may not
 * move under a finger, so it keeps its order while it is pointed at or has the
 * focus. Whoever is new comes last, and whoever left keeps their row for now.
 * Before the distances are in there is no order to keep yet: a window opens with
 * the focus on its first row, and would show the wrong person as the nearest.
 */
function useSteady(choices: Choice[], located: boolean) {
  const [isTouched, setIsTouched] = useState(false)
  const [held, setHeld] = useState<Choice[] | null>(null)
  if (isTouched && located && !held) setHeld(choices)
  if (!isTouched && held) setHeld(null)
  const uidOf = ({ responder }: Choice) => responder.uid
  const find = (list: Choice[], uid: string) => list.find((one) => uidOf(one) === uid)
  const steady = held
    ? [
        ...held.map((one) => find(choices, uidOf(one)) ?? one),
        ...choices.filter((one) => !find(held, uidOf(one))),
      ]
    : choices
  const hold = () => {
    setIsTouched(true)
  }
  // Whoever is new comes last and moves nobody.
  const order = (held ?? choices).map(uidOf).join()
  return {
    ...{ steady, order },
    handlers: {
      onPointerEnter: hold,
      onFocus: hold,
      onPointerLeave: ({ currentTarget }: { currentTarget: Element }) => {
        if (!currentTarget.contains(document.activeElement)) setIsTouched(false)
      },
      onBlur: ({ currentTarget, relatedTarget }: FocusEvent) => {
        if (!currentTarget.contains(relatedTarget)) setIsTouched(false)
      },
    },
  }
}

/** One of our own who would be in the list if they did not need help. */
function NotThem() {
  const { responders } = useLive()
  const people = responders.filter(
    (one) => one.active && one.availability === 'available' && cryOf(one),
  )
  return people.map((person) => (
    <p key={person.uid} className="mt-2 font-semibold text-alarm">
      {person.name} needs help and cannot be sent. <CallResponder responder={person} named />
    </p>
  ))
}

export function ChooseTeam(props: Parameters<typeof FreeTeams>[0]) {
  return (
    <>
      <FreeTeams {...props} />
      <NotThem />
    </>
  )
}

function FreeTeams({
  choices,
  located,
  picked,
  onPick,
  one = false,
}: {
  choices: Choice[]
  located: boolean
  picked: string[]
  onPick: (uids: string[]) => void
  one?: boolean
}) {
  const { scope } = useLive()
  const [all, setAll] = useState(false)
  const { steady, order, handlers } = useSteady(choices, located)
  // When the distances come the rows change places once. A tick then is for another person.
  const [hasMoved] = usePaused(order, MOVED_MS)
  if (steady.length === 0) {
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
  // Nobody is ever ticked out of sight.
  const shown = steady.filter(
    ({ responder }, i) => all || i < SHOWN || picked.includes(responder.uid),
  )
  const allFar = located && shown.length > 1 && shown.every(({ km }) => km === undefined)
  const toggle = (uid: string) => {
    if (hasMoved) return
    if (one) onPick([uid])
    else onPick(picked.includes(uid) ? picked.filter((id) => id !== uid) : [...picked, uid])
  }
  return (
    <fieldset {...handlers} className="min-w-0">
      <legend className="sr-only">{one ? 'Choose one person' : 'Choose who goes'}</legend>
      {allFar && (
        <p className="mb-2 text-[14px] text-soft">We do not know how far away they are.</p>
      )}
      <div className="space-y-2">
        {shown.map((choice) => (
          <ChoiceRow
            key={choice.responder.uid}
            choice={choice}
            one={one}
            gone={!choices.includes(choice)}
            located={located}
            allFar={allFar}
            reason={choice === choices[0] ? reasonFor(choice, scope.level) : null}
            picked={picked.includes(choice.responder.uid)}
            onToggle={() => {
              toggle(choice.responder.uid)
            }}
          />
        ))}
      </div>
      {steady.length > shown.length && (
        <Button
          look="bare"
          className="mt-1 w-full"
          onClick={() => {
            setAll(true)
          }}
        >
          Show {steady.length - shown.length} more
        </Button>
      )}
    </fieldset>
  )
}
