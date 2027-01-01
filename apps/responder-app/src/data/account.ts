import { useEffect } from 'react'
import { multiFactor, type User } from 'firebase/auth'
import { useAuth } from '@bantayog/shared-ui'
import { recall, remember } from '../lib/remember'

/** Emulator accounts have no second step and no claims to check. */
const IS_LOCAL = import.meta.env.VITE_USE_EMULATOR === 'true'
const STORE = 'account'

/** Firebase itself knows who set up the second step. The server's own mark is never set. */
const hasSecondStep = (user: User) => multiFactor(user).enrolledFactors.length > 0

export type Account =
  | { state: 'in'; uid: string }
  | { state: 'out' | 'checking' | 'needs_second_step' | 'not_a_responder' | 'cannot_check' }

interface Seen {
  user: User | null
  claims: Record<string, unknown> | null
  loading: boolean
  /** Who was let in on this phone before. */
  known: unknown
}

/** Before Firebase has said who is signed in, which can take half a minute on a weak line. */
function nobodyYet({ loading, known }: Seen): Account {
  if (!loading) return { state: 'out' }
  return typeof known === 'string' ? { state: 'in', uid: known } : { state: 'checking' }
}

function unproven(uid: string, { loading, known }: Seen): Account {
  if (known === uid) return { state: 'in', uid }
  return { state: loading ? 'checking' : 'cannot_check' }
}

function decide(seen: Seen): Account {
  const { user, claims } = seen
  if (!user) return nobodyYet(seen)
  const { uid } = user
  if (IS_LOCAL) return { state: 'in', uid }
  if (!claims) return unproven(uid, seen)
  if (claims.role !== 'responder') return { state: 'not_a_responder' }
  return hasSecondStep(user) ? { state: 'in', uid } : { state: 'needs_second_step' }
}

/**
 * May this person use the app on this phone? The server decides again on every
 * request; this only decides which screen to show. So somebody who was let in
 * before is let in without a line: being locked out of a running job because the
 * signal dropped is worse than anything this check could prevent.
 */
export function useAccount(): Account {
  const { user, claims, loading, refreshClaims } = useAuth()
  const known = recall(STORE)
  const account = decide({ user, claims, loading, known })
  const uid = user?.uid
  const isProven = account.state === 'in' && uid !== undefined && (IS_LOCAL || claims !== null)
  const isOut = !loading && !uid
  const mustAsk = uid !== undefined && !loading && claims === null

  useEffect(() => {
    if (isProven) remember(STORE, uid)
    else if (claims || isOut) remember(STORE, null)
  }, [isProven, uid, claims, isOut])

  useEffect(() => {
    if (!mustAsk) return
    const ask = () => void refreshClaims()
    window.addEventListener('online', ask)
    return () => {
      window.removeEventListener('online', ask)
    }
  }, [mustAsk, refreshClaims])

  return account
}
