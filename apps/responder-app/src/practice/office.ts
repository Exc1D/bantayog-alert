import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'
import { asTold, isOpen, PRACTICE_JOB, withSaved, type Job, type JobNow } from '../data/job'
import type { Saved, Update } from '../data/outbox'
import { rememberClosed, rememberPressed, SAFE, saidSafe, sosState } from '../job/sos'
import type { Words } from '../lib/filipino'
import { t } from '../lib/language'
import { recall, remember } from '../lib/remember'
import { COACH, DRILLS } from './drills'
import type { DrillId } from './patches'

/**
 * An office that is only in this phone. It answers the way the real one does, so the
 * screens in practice are the real screens. Nothing here can reach the server.
 */
export interface Practice {
  drill: DrillId
  job: Job
  saved: Saved[]
  /** Since when the signal is away, in the drill about that. */
  lostAt?: number
  /** What already happened, so that it happens once. */
  hasTwisted?: true
  hadHelp?: true
}

const ANSWER_MS = 180_000
/** A slow line takes about this long. */
const SEND_MS = 900
const TWIST_MS = 2_500
const LOST_MS = 9_000
const OPENS_MS = 4_000

const near = (at: number, townId?: string): NonNullable<Job['location']> => {
  const town = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === townId)
  const { lat, lng } = town?.centroid ?? { lat: 14.1121, lng: 122.9554 }
  return { lat: lat + (at % 7) / 1_000, lng: lng + (at % 5) / 1_000 }
}

/** What the screens remember about a job must not come from the last practice. */
function forgetLast() {
  for (const name of ['news', 'to-new-place', 'sos', 'sos-pressed']) {
    remember(`${name}:${PRACTICE_JOB}`, null)
  }
}

export function begin(drill: DrillId, now: number, townId?: string): Practice {
  forgetLast()
  const { title, words, places, people } = DRILLS[drill]
  const town = CAMARINES_NORTE_MUNICIPALITIES.find(({ id }) => id === townId)
  remember(`caller:${PRACTICE_JOB}`, { phone: '0', words: t(words) })
  const job: Job = {
    ...{ id: PRACTICE_JOB, reportId: PRACTICE_JOB, status: 'pending', stage: 'asked' },
    ...{ type: t(title), severity: 'low', barangay: '', townId: townId ?? '' },
    town: town?.label ?? t('Practice'),
    landmark: t(places[now % places.length] ?? places[0]),
    ...{ pin: 'exact', location: near(now, townId) },
    ...{ sentAt: now, changedAt: now, answerBy: now + ANSWER_MS },
    ...(people && { people }),
  }
  return { drill, job, saved: [] }
}

export const jobOf = ({ job, saved }: Practice): JobNow => withSaved(job, saved)

export function add(p: Practice, updates: Update[], now: number, undoFor = 0): Practice {
  const more = updates.map((update, i) => ({
    ...{ id: `practice-${String(now)}-${String(i)}`, uid: PRACTICE_JOB, update },
    ...{ dispatchId: PRACTICE_JOB, at: now, heldUntil: now + undoFor },
  }))
  return { ...p, saved: [...p.saved, ...more] }
}

export const takeBack = (p: Practice, ids: string[]): Practice => ({
  ...p,
  saved: p.saved.filter(({ id }) => !ids.includes(id)),
})

export function pressSos(p: Practice, now: number): Practice {
  const job = jobOf(p)
  const state = sosState(job)
  const isAgain = state === 'open' && saidSafe(job)
  if (state === 'sending' || (state === 'open' && !isAgain)) return p
  rememberPressed(p.job)
  return add(p, [{ kind: 'sos', ...(isAgain && { isAgain }) }], now)
}

export function readAnswer(p: Practice): void {
  rememberClosed(p.job)
}

/** The office takes what is ready to go, in the order it was tapped. */
function take(p: Practice, now: number): Practice {
  const next = p.saved[0]
  if (p.lostAt !== undefined || !next || now < Math.max(next.heldUntil, next.at) + SEND_MS) return p
  const hadHelp = p.hadHelp ?? next.update.kind === DRILLS[p.drill].must
  return {
    ...p,
    job: asTold(p.job, { ...next, arrivedAt: now }),
    saved: p.saved.slice(1),
    ...(hadHelp && { hadHelp }),
  }
}

const isOnTheRoad = ({ stage }: Job) => stage === 'on_the_way' || stage === 'at_scene'

/** On the way the place moves, or the signal goes. */
function twist(p: Practice, now: number): Practice {
  const { onTheWay, places } = DRILLS[p.drill]
  if (p.lostAt !== undefined && now - p.lostAt > LOST_MS) {
    const { lostAt: _, ...back } = p
    return back
  }
  const isTime = isOnTheRoad(p.job) && now - p.job.changedAt > TWIST_MS
  if (!onTheWay || p.hasTwisted || !isTime) return p
  if (onTheWay === 'no_signal') return { ...p, hasTwisted: true, lostAt: now }
  const other = places.find((place) => t(place) !== p.job.landmark) ?? places[0]
  const moved = {
    ...{ landmark: t(other), location: near(now + 3, p.job.townId) },
    news: { at: now, what: ['place' as const] },
  }
  return { ...p, hasTwisted: true, job: { ...p.job, ...moved } }
}

/** Somebody opens the SOS, and writes down that they are safe once they said so. */
function answerSos(p: Practice, now: number): Practice {
  const { sosAt, sosSeenAt, says } = p.job
  if (sosAt === undefined) return p
  if (sosSeenAt === undefined) {
    return now - sosAt > OPENS_MS ? { ...p, job: { ...p.job, sosSeenAt: now } } : p
  }
  if (says?.text !== SAFE || says.at < sosAt || now - says.at < OPENS_MS) return p
  const { sosAt: _at, sosPressedAt: _pressed, sosSeenAt: _seen, ...job } = p.job
  return { ...p, job: { ...job, sosAnsweredAt: now, sosOutcome: 'safe' } }
}

type HelpState = NonNullable<Job['help']>['state']
const NEXT_HELP: Partial<Record<HelpState, HelpState>> = { called: 'coming', coming: 'there' }

/** Whoever asks for help reads what becomes of it, like with the real office. */
function sendHelp(p: Practice, now: number): Practice {
  const { backupAt, help } = p.job
  if (backupAt === undefined || now - (help?.at ?? backupAt) < OPENS_MS) return p
  const state = help ? NEXT_HELP[help.state] : 'called'
  return state ? { ...p, job: { ...p.job, help: { state, who: ['BFP'], at: now } } } : p
}

/** The same object when nothing happened, so that nothing is drawn again. */
export const step = (p: Practice, now: number) =>
  sendHelp(answerSos(twist(take(p, now), now), now), now)

export type Ending = 'won' | 'forgot' | 'said_no'
/** Null while it still goes on. */
export function endingOf({ job, drill, hadHelp }: Practice): Ending | null {
  if (isOpen(job.stage)) return null
  if (job.stage !== 'finished') return 'said_no'
  return DRILLS[drill].must && !hadHelp ? 'forgot' : 'won'
}

const hasUnseen = ({ news }: Job) =>
  news !== undefined && news.at > Number(recall(`news:${PRACTICE_JOB}`))

function coachSos(job: JobNow): Words | null {
  const state = sosState(job)
  if (state === 'sending') return 'It is on its way to the office.'
  if (state === 'open' && saidSafe(job)) return 'The office still calls you to be sure.'
  if (state === 'open') {
    return job.sosSeenAt === undefined
      ? 'It got there, but nobody opened it yet. For real, you call now.'
      : 'Somebody opened it. Are you away from the geese? Say that you are safe.'
  }
  return state === 'answered' ? 'Read the answer, and go back to the job.' : null
}

/** One sentence: what to try now. */
export function coach(p: Practice): Words {
  const job = jobOf(p)
  if (!isOpen(job.stage)) return 'That was it.'
  if (!isOpen(job.now)) return 'A slip? For five seconds you can take it back.'
  const sos = coachSos(job)
  if (sos) return sos
  if (hasUnseen(job)) return 'It walked away! Say that you saw the new place.'
  if (p.lostAt !== undefined)
    return 'No signal. Tap as always: the phone keeps it and sends it later.'
  if (p.hadHelp && job.now === 'at_scene') {
    return job.backupAt !== undefined && job.help?.state !== 'there'
      ? 'The phone says who is coming. Watch the top of the page.'
      : 'Well done. Now finish the job.'
  }
  return COACH[job.now] ?? DRILLS[p.drill].atScene
}
