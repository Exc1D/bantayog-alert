import { signOut } from 'firebase/auth'
import { forgetDraft } from '../components/FeedTab/composer-draft.js'
import { forgetRinging, turnOffRinging } from '../lib/ringing.js'
import { auth, fns, httpsCallable } from './firebase.js'
import { forgetAllReports } from './localForageReports.js'

/** The phone must not know more about them than the office does. An unsent report stays. */
async function forgetAndSignOut(): Promise<void> {
  try {
    await forgetAllReports()
  } catch (err: unknown) {
    // The server has already said yes. Staying signed in would only hide that.
    console.error('[erasure] could not clear the reports on this phone', err)
  }
  forgetDraft()
  await turnOffRinging().catch((err: unknown) => {
    console.warn('[erasure] this phone may still ring for warnings', err)
    forgetRinging()
  })
  await signOut(auth())
}

export async function requestDataErasureAndSignOut(): Promise<void> {
  try {
    await httpsCallable(fns(), 'requestDataErasure')({})
  } catch (err: unknown) {
    const code = (err as { code?: string }).code
    if (code !== 'already-exists') throw err
  }
  await forgetAndSignOut()
}

/** False when they sent or posted something: then the office looks first. */
export async function deleteGuestAndSignOut(): Promise<boolean> {
  const { data } = await httpsCallable(fns(), 'deleteOwnAnonymousAccount')()
  await forgetAndSignOut()
  return (data as { deleted?: unknown }).deleted === true
}
