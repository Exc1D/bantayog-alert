import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { onAuthStateChanged, signOut, type User } from 'firebase/auth'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useToast } from '../../hooks/useToast.js'
import { auth, hasFirebaseConfig } from '../../services/firebase.js'

/** Who is using this phone. Reports made without an account count as nobody. */
export function useAccount(): {
  name: string
  isRegistered: boolean
  leave: () => Promise<void>
} {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { t } = useLanguage()
  const [user, setUser] = useState<User | null>(null)

  useEffect(() => {
    if (!hasFirebaseConfig()) return undefined
    return onAuthStateChanged(auth(), setUser)
  }, [])

  const isRegistered = user !== null && !user.isAnonymous
  return {
    name: isRegistered ? (user.displayName?.trim() ?? '') : '',
    isRegistered,
    leave: async () => {
      try {
        await signOut(auth())
        void navigate('/', { replace: true })
      } catch (err: unknown) {
        console.error('[profile] sign-out failed:', err)
        toast(t('profile.signOutFailed'), 'error')
      }
    },
  }
}
