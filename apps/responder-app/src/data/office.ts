import { doc, updateDoc } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '../app/firebase'
import { NEEDS_HELP } from '@bantayog/shared-validators'
import { remember } from '../lib/remember'
import { suspectLine } from './dead-line'
import { rememberAnswer } from './ask'
import { rememberHere } from './roll-call'
import { createOutbox, type Saved, type Update } from './outbox'
import { backAt, lastTold } from './seen-jobs'

/** A line that brings nothing for this long is dead. The update stays saved and is sent again. */
const PATIENCE_MS = 15_000
/** Somebody in danger, or who calls for help, cannot wait that long for the next try. */
const URGENT_PATIENCE_MS = 5_000
const URGENT_AGAIN_MS = 2_000

const URGENT: readonly Update['kind'][] = ['sos', 'backup']
const hasUrgent = (uid: string) =>
  outbox
    .waiting(uid)
    .some(
      ({ update }) =>
        URGENT.includes(update.kind) || (update.kind === 'here' && update.text === NEEDS_HELP),
    )

const nextStep = (update: Extract<Update, { kind: 'step' | 'finish' }>) =>
  update.kind === 'step' ? { to: update.to } : { to: 'resolved', resolutionSummary: update.summary }

/** Which server action an update is, and what it takes. */
type DutyUpdate = Extract<Update, { kind: 'duty' }>
type ForServer = Saved & { update: Exclude<Update, DutyUpdate> }

export function request({ update, dispatchId, id, at }: ForServer): [name: string, data: object] {
  // These are not about the steps of a job, so they do not carry the same things.
  if (update.kind === 'sos') return ['triggerSOS', { dispatchId, pressedAt: at }]
  if (update.kind === 'report') {
    return ['submitResponderWitnessedReport', { ...update.seen, idempotencyKey: id }]
  }
  if (update.kind === 'here') {
    const { callId, text } = update
    return ['answerRollCall', { callId, text, saidAt: at, idempotencyKey: id }]
  }
  if (update.kind === 'answer') {
    const { askId, text, photoUploadId } = update
    const answer = { askId, text, saidAt: at, idempotencyKey: id }
    return ['answerAsk', { ...answer, ...(photoUploadId && { photoUploadId }) }]
  }
  const base = { dispatchId, idempotencyKey: id }
  switch (update.kind) {
    case 'accept':
      return ['acceptDispatch', base]
    case 'step':
    case 'finish':
      return ['advanceDispatch', { ...base, ...nextStep(update) }]
    case 'decline':
      return ['declineDispatch', { ...base, declineReason: update.reason }]
    case 'stop':
      return ['markDispatchUnableToComplete', { ...base, reason: update.reason }]
    case 'backup':
      return ['requestBackup', { ...base, reason: update.reason }]
    case 'say':
      return ['teamSays', { ...base, text: update.text, saidAt: at }]
    case 'seen':
      return ['teamSays', { ...base, sawNewsAt: update.newsAt, saidAt: at }]
    case 'camera':
      return ['setCamera', { ...base, on: update.on }]
    case 'photo':
      return ['teamSays', { ...base, photoUploadId: update.photoUploadId, saidAt: at }]
  }
}

/** Without a line this would wait forever, and nothing would try again. */
function saveDuty(uid: string, { duty, reason }: DutyUpdate): Promise<void> {
  const late = new Promise<never>((_, reject) => {
    setTimeout(() => {
      reject(new Error('no answer in time'))
    }, PATIENCE_MS)
  })
  const saving = updateDoc(doc(db, 'responders', uid), {
    availabilityStatus: duty,
    // Not deleted: the security rule reads it, and refuses a record without it.
    availabilityReason: reason ?? null,
    updatedAt: Date.now(),
  })
  return Promise.race([saving, late])
}

/** After these the job is gone from the screen, so nothing else says that it arrived. */
const LAST_WORDS: readonly Update['kind'][] = ['finish', 'stop', 'decline', 'answer', 'here']

/** What this phone keeps of an update, once the server has it. */
function rememberTold(saved: Saved): void {
  const { update, uid, at } = saved
  const now = Date.now()
  if (LAST_WORDS.includes(update.kind)) remember(lastTold(uid), { update, at: now })
  if (update.kind === 'finish' || update.kind === 'stop') remember(backAt(uid), now)
  if (update.kind === 'answer') rememberAnswer(update, at)
  if (update.kind === 'here') rememberHere(update, at)
}

const isDuty = (saved: Saved): saved is Saved & { update: DutyUpdate } =>
  saved.update.kind === 'duty'

/** By the clock of the server, for what it writes on the job with that same time. */
const ITS_OWN_TIME: readonly Update['kind'][] = ['backup', 'say', 'sos', 'camera']

/** Nothing on the job changes with these. */
const NOT_ON_JOB: readonly Update['kind'][] = ['report', 'answer', 'here', 'photo']

/** What the job on this phone will show, and since when. */
function arrivedAt({ update }: Saved, answer: unknown): number | undefined {
  if (NOT_ON_JOB.includes(update.kind)) return undefined
  const { at } = (answer ?? {}) as { at?: unknown }
  if (ITS_OWN_TIME.includes(update.kind)) return typeof at === 'number' ? at : undefined
  return Date.now()
}

async function send(saved: Saved): Promise<number | undefined> {
  if (isDuty(saved)) {
    await saveDuty(saved.uid, saved.update)
    return undefined
  }
  const [name, data] = request(saved as ForServer)
  const timeout = hasUrgent(saved.uid) ? URGENT_PATIENCE_MS : PATIENCE_MS
  const { data: answer } = await httpsCallable(functions, name, { timeout })(data)
  rememberTold(saved)
  return arrivedAt(saved, answer)
}

export const outbox = createOutbox({ send })

/** Quickly at first, then twice a minute for as long as it takes. */
const AGAIN_MS = [1_000, 3_000, 8_000, 15_000, 30_000]

/** Sends whatever waits, now and every time there is a new chance. Returns a stop. */
export function keepSending(uid: string): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let tries = 0
  let isStopped = false

  function plan() {
    clearTimeout(timer)
    const waiting = outbox.waiting(uid)
    if (isStopped || waiting.length === 0) return
    const held = Math.max(...waiting.map(({ heldUntil }) => heldUntil)) - Date.now()
    const pause = AGAIN_MS[Math.min(tries, AGAIN_MS.length - 1)] ?? 0
    const again = hasUrgent(uid) ? Math.min(pause, URGENT_AGAIN_MS) : pause
    timer = setTimeout(go, held > 0 ? held + 50 : again)
  }
  function go() {
    clearTimeout(timer)
    tries += 1
    void outbox.send(uid).then(() => {
      if (outbox.waiting(uid).some(({ heldUntil }) => heldUntil <= Date.now())) suspectLine()
      plan()
    })
  }
  function goNow() {
    tries = 0
    go()
  }
  function onHide() {
    if (document.visibilityState === 'hidden') outbox.release()
    goNow()
  }

  let known = outbox.waiting(uid).length
  const unsubscribe = outbox.subscribe(() => {
    const now = outbox.waiting(uid).length
    if (now > known) goNow()
    known = now
  })
  window.addEventListener('online', goNow)
  document.addEventListener('visibilitychange', onHide)
  goNow()
  return () => {
    isStopped = true
    clearTimeout(timer)
    unsubscribe()
    window.removeEventListener('online', goNow)
    document.removeEventListener('visibilitychange', onHide)
  }
}
