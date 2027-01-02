import {
  isCallingForHelp,
  NEEDS_HELP,
  ROLL_CALLS,
  type RollCall,
  type RollCallWho,
} from '@bantayog/shared-validators'
import { cryOf, type Agency, type Responder } from './incidents'
import { townName, type Scope } from './scope'

/** Who can come now, and who is safe, says nothing after this. */
const OLD_MS = 12 * 60 * 60_000

/** These answers need somebody at the office, so they come first. */
const BAD_ANSWERS: readonly string[] = [NEEDS_HELP, 'No sound']
export const isBadAnswer = (text: string) => BAD_ANSWERS.includes(text)

/** Who was asked, with the question as it stands on them. */
export interface One {
  person: Responder
  call: RollCall
}

/** One question, and what everybody who was asked says. */
export interface Asked {
  call: RollCall
  answers: { text: string; ones: One[] }[]
  /** They needed help, and an office has reached them since. */
  reached: One[]
  /** They can still answer. */
  silent: One[]
  /** Sent to an incident since then. They have the radio. */
  out: One[]
  /** Asked something else since then, so nobody can see what they say to this. */
  gone: number
}

/** The newest question first. */
export function askedOf(responders: Responder[], out: Set<string>, now: number): Asked[] {
  const all = new Map<string, One[]>()
  for (const person of responders) {
    for (const call of person.calls ?? []) {
      if (now - call.at > OLD_MS) continue
      all.set(call.id, [...(all.get(call.id) ?? []), { person, call }])
    }
  }
  return [...all.values()]
    .flatMap((ones) => {
      const active = ones.filter(({ person }) => person.active)
      const call = active[0]?.call
      const gone = Math.max(0, (call?.asked ?? 0) - ones.length)
      return call ? [{ call, gone, ...sorted(call, active, out) }] : []
    })
    .sort((a, b) => b.call.at - a.call.at)
}

const isReached = ({ call }: One) => call.answer?.text === NEEDS_HELP && !isCallingForHelp(call)

function sorted({ kind }: RollCall, ones: One[], out: Set<string>) {
  const byName = [...ones].sort((a, b) => a.person.name.localeCompare(b.person.name))
  const quiet = byName.filter(({ call }) => !call.answer)
  // A call for help is an answer to every question.
  const texts = new Set([...BAD_ANSWERS, ...ROLL_CALLS[kind].answers])
  return {
    answers: [...texts]
      .map((text) => ({
        text,
        ones: byName.filter((one) => one.call.answer?.text === text && !isReached(one)),
      }))
      .filter((answer) => answer.ones.length > 0),
    reached: byName.filter(isReached),
    silent: quiet.filter(({ person }) => !out.has(person.uid)),
    out: quiet.filter(({ person }) => out.has(person.uid)),
  }
}

/** Only who asked sees everybody who was asked. Another office sees its own people of them. */
export function seesAll(
  { office }: RollCall,
  scope: Scope,
  agencies: Map<string, Pick<Agency, 'name'>>,
): boolean {
  if (scope.level === 'province') return true
  return scope.level === 'town'
    ? office === `${townName(scope.townId)} MDRRMO`
    : office === agencies.get(scope.agencyId)?.name
}

/** They said that they need help, and nobody here has reached them yet. The first one first. */
export const callingForHelp = (responders: Responder[]): Responder[] =>
  responders.filter((person) => cryOf(person)).sort((a, b) => saidAt(a) - saidAt(b))

/** By the clock of the server. */
export const saidAt = (person: Responder): number => cryOf(person)?.answer?.gotAt ?? 0

/** What rings until somebody has looked at it. Said again, it rings again. */
export const helpKey = (person: Responder) => `help:${person.uid}:${String(saidAt(person))}`

/** They took back their own call for help. */
export const saysSafe = ({ calls = [] }: Responder): boolean =>
  calls.some(({ kind, answer }) => kind === 'safe' && answer && answer.text !== NEEDS_HELP)

/** The same people that the server asks. It looks again when it rings them. */
export function whoIsAsked(
  responders: Responder[],
  { who, townId, out }: { who: RollCallWho; townId: string; out: Set<string> },
): { people: Responder[]; inNeed: Responder[] } {
  const meant = responders
    .filter(({ active, uid }) => active && !out.has(uid))
    .filter((person) => !townId || person.townId === townId)
    .filter(
      ({ availability }) =>
        who === 'everyone' || (availability === 'off_duty') === (who === 'off_duty'),
    )
  return {
    people: meant.filter((person) => !cryOf(person)),
    inNeed: meant.filter((person) => cryOf(person)),
  }
}
