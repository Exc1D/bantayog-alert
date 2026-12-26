import { useEffect, useState } from 'react'
import { onIdTokenChanged } from 'firebase/auth'
import { auth, hasFirebaseConfig } from '../services/firebase.js'

export interface Me {
  /** This phone's own id, with or without an account. */
  uid: string | null
  /** The server takes posts and flags from accounts only. Reports need none. */
  needsAccount: boolean
}

const NOT_KNOWN_YET: Me = { uid: null, needsAccount: false }

export function useMe(): Me {
  const [me, setMe] = useState(NOT_KNOWN_YET)
  useEffect(() => {
    if (!hasFirebaseConfig()) return undefined
    let latest = 0
    const stop = onIdTokenChanged(auth(), (user) => {
      const turn = ++latest
      if (!user) {
        setMe({ uid: null, needsAccount: true })
        return
      }
      user
        .getIdTokenResult()
        .then(({ claims }) => {
          if (turn !== latest) return
          setMe({ uid: user.uid, needsAccount: claims.accountStatus !== 'active' })
        })
        .catch((err: unknown) => {
          // Offline, most likely. The server still decides when something is posted.
          console.warn('[useMe] could not read the account status:', err)
          if (turn === latest) setMe({ uid: user.uid, needsAccount: false })
        })
    })
    return () => {
      latest = -1
      stop()
    }
  }, [])
  return me
}
