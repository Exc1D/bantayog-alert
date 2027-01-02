import { NO_JOB } from './outbox'

/** The same names as in public/sw.js. */
const ANSWERS = 'bantayog_answers'
const ANSWER = '/answer'
/** An old tap must not answer a new call. */
const FRESH_MS = 2 * 60_000

/** "I'm going" was tapped on the alert itself. Counts once, and only for that call. */
export async function takeAnswer(calls: string[]): Promise<string | null> {
  if (!('caches' in window)) return null
  const answers = await caches.open(ANSWERS)
  const saved = await answers.match(ANSWER)
  if (!saved) return null
  const { dispatchId, at } = (await saved.json()) as { dispatchId: string; at: number }
  const isFresh = Date.now() - at < FRESH_MS
  if (isFresh && !calls.includes(dispatchId)) return null
  await answers.delete(ANSWER)
  return isFresh ? dispatchId : null
}

/** It was answered in the app, so the alerts outside are over too. */
export async function closeAlert(dispatchId: string): Promise<void> {
  const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined
  const registration = await worker?.getRegistration()
  const alerts = (await registration?.getNotifications()) ?? []
  // A question to somebody who is free is about no job.
  const about = dispatchId === NO_JOB ? '' : dispatchId
  const tags = ['job', 'news', 'ask', 'roll_call'].map((kind) => `${kind}-${about}`)
  alerts
    .filter(({ tag }) => tags.some((one) => tag === one || tag.startsWith(`${one}-`)))
    .forEach((alert) => {
      alert.close()
    })
}
