import { signOut } from 'firebase/auth'
import { arrayRemove, doc, updateDoc } from 'firebase/firestore'
import { auth, db } from '../app/firebase'
import { forgetCallers } from '../hooks/useCaller'
import { forgetDraft, forgetWords } from '../lib/draft'
import { forgetAll, recall, remember } from '../lib/remember'
import { dropPushToken } from '../services/push-client'
import { ANSWERED } from './ask'
import { tokenStore } from './Reach'
import { ROLL_CALL } from './roll-call'
import { forgetLastJob, rememberJobs } from './seen-jobs'

/** The next person on this phone must not get the calls of the one before. */
async function stopRinging(uid: string): Promise<void> {
  const token = recall(tokenStore(uid))
  if (typeof token !== 'string') return
  await updateDoc(doc(db, 'responders', uid), {
    ...{ fcmTokens: arrayRemove(token), updatedAt: Date.now() },
  })
  remember(tokenStore(uid), null)
  await dropPushToken()
}

const PATIENCE_MS = 5_000

export async function leave(uid: string): Promise<void> {
  await Promise.race([
    stopRinging(uid).catch((err: unknown) => {
      console.error('[sign-out] this phone may still ring for them', err)
    }),
    new Promise((resolve) => setTimeout(resolve, PATIENCE_MS)),
  ])
  rememberJobs(uid, [])
  forgetLastJob(uid)
  // What callers and this person wrote is not for the next one.
  forgetCallers()
  forgetWords()
  forgetAll(ANSWERED)
  forgetAll(ROLL_CALL)
  forgetDraft()
  await signOut(auth)
}
