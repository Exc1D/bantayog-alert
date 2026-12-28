import { httpsCallable } from 'firebase/functions'
import { functions } from '../app/firebase'
import { createOutbox, type Saved, type Update } from './outbox'

/** A line that brings nothing for this long is dead. The update stays saved and is sent again. */
const PATIENCE_MS = 15_000

const nextStep = (update: Extract<Update, { kind: 'step' | 'finish' }>) =>
  update.kind === 'step' ? { to: update.to } : { to: 'resolved', resolutionSummary: update.summary }

/** Which server action an update is, and what it takes. */
export function request({ update, dispatchId, id, at }: Saved): [name: string, data: object] {
  // These two are not an answer to a job, so they do not carry the same things.
  if (update.kind === 'sos') return ['triggerSOS', { dispatchId }]
  if (update.kind === 'report') {
    return ['submitResponderWitnessedReport', { ...update.seen, idempotencyKey: id }]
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
  }
}

export const outbox = createOutbox({
  send: (saved) => {
    const [name, data] = request(saved)
    return httpsCallable(functions, name, { timeout: PATIENCE_MS })(data)
  },
})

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
    const again = AGAIN_MS[Math.min(tries, AGAIN_MS.length - 1)] ?? 0
    timer = setTimeout(go, held > 0 ? held + 50 : again)
  }
  function go() {
    clearTimeout(timer)
    tries += 1
    void outbox.send(uid).then(plan)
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
