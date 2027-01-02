import {
  NEEDS_HELP,
  TEAM_WORDS,
  type AdvanceDispatchTarget,
  type RollCallAnswer,
} from '@bantayog/shared-validators'
import type { Duty } from './useMe'

/**
 * Every tap a responder makes for the office goes through here. It is written on
 * the phone first and sent after, in order, as often as it takes: at the scene
 * there is often no signal, and a tap that is lost is a team nobody knows about.
 * Nothing leaves this list before the server itself has answered, and what is about a
 * job stays until the live copy of the job shows it: that comes over another line, which
 * can be dead for half a minute while the server has the tap already.
 */

/** For what belongs to no job: what they saw, whether they can be sent, a question. */
export const NO_JOB = 'none'

export type Update =
  | { kind: 'accept' }
  | { kind: 'step'; to: Exclude<AdvanceDispatchTarget, 'resolved'> }
  | { kind: 'finish'; summary: string }
  | { kind: 'decline'; reason: string }
  | { kind: 'stop'; reason: string }
  | { kind: 'backup'; reason: string }
  | { kind: 'say'; text: string }
  /** isAgain: they said "I am safe", and they are not. */
  | { kind: 'sos'; isAgain?: true }
  /** They read what the office changed. */
  | { kind: 'seen'; newsAt: number }
  /** `words`: what was asked. It belongs to no job. */
  | { kind: 'answer'; askId: string; words: string; text: string; photoUploadId?: string }
  /** "Look at this", without being asked. The photo itself is in photos.ts. */
  | { kind: 'photo'; photoUploadId: string }
  /** The office may look through this phone, or not any more. */
  | { kind: 'camera'; on: boolean }
  /** Whether they can be sent. It belongs to no job. */
  | { kind: 'duty'; duty: Duty; reason?: string }
  /** What they say to a question that the office asks everybody. It belongs to no job. */
  | { kind: 'here'; callId: string; text: RollCallAnswer }
  /** Another emergency they saw. It belongs to no job. */
  | { kind: 'report'; seen: Seen }

export interface Seen {
  reportType: string
  severity: string
  description: string
  publicLocation: { lat: number; lng: number }
  photoUploadId?: string
}

export interface Saved {
  /** Also the server's idempotency key: sent twice, it is done once. */
  id: string
  uid: string
  dispatchId: string
  update: Update
  /** When it was tapped. */
  at: number
  /** Until then it can be taken back. */
  heldUntil: number
  /** Which call it was about: the same job can be sent to them again. */
  callAt?: number
  /** The server said no. */
  isRefused?: true
  /** The server has it since then, and this phone's copy of the job may not show it yet. */
  arrivedAt?: number
}

/** Gives back since when the server has it, if the job on this phone will show it. */
export type Send = (saved: Saved) => Promise<unknown>

const STORE = 'bantayog.responder.outbox'

/** The office does not have it, and it can still get there. */
export const isWaiting = ({ isRefused, arrivedAt }: Saved) => !isRefused && arrivedAt === undefined

/** These follow from each other: once one is refused, the next makes no sense. */
const STEPS: readonly Update['kind'][] = ['accept', 'step', 'finish', 'decline', 'stop']
const isStep = ({ kind }: Update) => STEPS.includes(kind)

const PLACE: string[] = [TEAM_WORDS.toNewPlace, TEAM_WORDS.atNewPlace]

/**
 * What must arrive in order: the steps of one job, going on and off duty, the camera, and
 * being on the way to a new place or there. The last one that arrives is what the office reads.
 */
function lineOf({ update, dispatchId }: Saved): string | null {
  if (update.kind === 'duty') return update.kind
  // The server keeps what was said last, so a call for help need not wait its turn.
  if (update.kind === 'here') return update.text === NEEDS_HELP ? null : update.kind
  if (update.kind === 'camera') return `${dispatchId}:camera`
  if (update.kind === 'say') return PLACE.includes(update.text) ? `${dispatchId}:place` : null
  return isStep(update) ? dispatchId : null
}

const NO = ['failed-precondition', 'permission-denied', 'not-found', 'invalid-argument']
const SAID_NO = new Set([...NO, 'already-exists'])

function isNo(err: unknown): boolean {
  return SAID_NO.has(String((err as { code?: unknown } | null)?.code).replace('functions/', ''))
}

const officeHasIt = ({ update }: Saved, err: unknown) =>
  update.kind === 'sos' && err instanceof Error && err.message.includes('already triggered')

function read(): Saved[] {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '[]') as Saved[]
  } catch (err) {
    console.error('[outbox] could not read what was saved', err)
    return []
  }
}

/** What the office must hear first, when both are still on this phone. */
const FIRST: Partial<Record<Update['kind'], Update['kind']>> = {
  // More help is only for someone who said yes.
  backup: 'accept',
  camera: 'accept',
  // After the end nobody would look for more help.
  finish: 'backup',
  stop: 'backup',
}
const mustWait = (one: Saved, waiting: Saved[]) =>
  waiting.some(
    (other) => other.dispatchId === one.dispatchId && other.update.kind === FIRST[one.update.kind],
  )

export function createOutbox({ send, now = Date.now }: { send: Send; now?: () => number }) {
  let list = read()
  const listeners = new Set<() => void>()
  const onTheWay = new Set<string>()
  let isStored = true

  function show(next: Saved[]) {
    list = next
    listeners.forEach((listener) => {
      listener()
    })
  }

  function change(edit: (list: Saved[]) => Saved[]) {
    // The app can be open twice: what the other one saved stays.
    const next = edit(isStored ? read() : list)
    try {
      localStorage.setItem(STORE, JSON.stringify(next))
      isStored = true
    } catch (err) {
      // It still goes out while the app stays open.
      isStored = false
      console.error('[outbox] could not save on this phone', err)
    }
    show(next)
  }

  window.addEventListener('storage', ({ key }) => {
    if (key === STORE && isStored) show(read())
  })

  const waitingOf = (uid: string) => list.filter((one) => one.uid === uid && isWaiting(one))

  function drop(ids: string[]) {
    change((all) => all.filter(({ id }) => !ids.includes(id)))
  }

  function arrived({ id }: Saved, answer: unknown) {
    if (typeof answer !== 'number') drop([id])
    else change((all) => all.map((one) => (one.id === id ? { ...one, arrivedAt: answer } : one)))
  }

  function refuse(saved: Saved) {
    change((all) =>
      all.flatMap((one) => {
        if (one.id === saved.id) return [{ ...one, isRefused: true as const }]
        const follows = one.dispatchId === saved.dispatchId && isStep(one.update)
        return isStep(saved.update) && follows && isWaiting(one) ? [] : [one]
      }),
    )
  }

  /** Only an answer from the server takes it off the list. */
  async function sendOne(saved: Saved): Promise<void> {
    onTheWay.add(saved.id)
    try {
      arrived(saved, await send(saved))
    } catch (err) {
      if (officeHasIt(saved, err)) drop([saved.id])
      else if (isNo(err)) refuse(saved)
      else console.warn('[outbox] not sent yet', saved.update.kind, err)
    } finally {
      onTheWay.delete(saved.id)
    }
  }

  /** The oldest of each line. An SOS, and what they saw, does not wait for anything. */
  function next(uid: string, tried: Set<string>): Saved[] {
    const lines = new Set<string>()
    const waiting = waitingOf(uid)
    return waiting.filter((one) => {
      const isFree = !tried.has(one.id) && !onTheWay.has(one.id) && one.heldUntil <= now()
      const line = lineOf(one)
      if (line === null) return isFree && !mustWait(one, waiting)
      if (lines.has(line)) return false
      lines.add(line)
      return isFree && !mustWait(one, waiting)
    })
  }

  async function sendAll(uid: string): Promise<void> {
    const tried = new Set<string>()
    for (let ready = next(uid, tried); ready.length > 0; ready = next(uid, tried)) {
      ready.forEach(({ id }) => tried.add(id))
      const isSos = ({ update }: Saved) => update.kind === 'sos'
      ready.sort((a, b) => Number(isSos(b)) - Number(isSos(a)))
      await Promise.all(ready.map(sendOne))
    }
  }

  return {
    add: (
      uid: string,
      dispatchId: string,
      updates: Update[],
      { undoFor = 0, callAt }: { undoFor?: number; callAt?: number | undefined } = {},
    ): string[] => {
      const at = now()
      const added = updates.map((update) => ({
        ...{ id: crypto.randomUUID(), uid, dispatchId, update },
        // Said with one tap, so they have one time and are taken back together.
        ...{ at, heldUntil: at + undoFor },
        ...(callAt !== undefined && { callAt }),
      }))
      change((all) => [...all, ...added])
      return added.map(({ id }) => id)
    },
    undo: drop,
    /** The job on this phone shows them now. */
    settle: (ids: string[]) => {
      if (ids.length > 0) drop(ids)
    },
    /** The phone goes back into the pocket: nobody will take it back any more. */
    release: () => {
      if (list.some(({ heldUntil }) => heldUntil > now())) {
        change((all) => all.map((one) => ({ ...one, heldUntil: 0 })))
      }
    },
    /** Can be asked at any time: what is already on its way is not sent twice. */
    send: (uid: string) => sendAll(uid),
    waiting: waitingOf,
    refused: (uid: string) => list.filter((one) => one.uid === uid && one.isRefused),
    /** They read what was refused. An SOS is never put away like that. */
    forget: (uid: string, dispatchId: string) => {
      const isRead = (one: Saved) =>
        one.uid === uid && one.dispatchId === dispatchId && one.isRefused
      change((all) => all.filter((one) => one.update.kind === 'sos' || !isRead(one)))
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** The whole list, for useSyncExternalStore: a new array only when it changed. */
    all: () => list,
  }
}
