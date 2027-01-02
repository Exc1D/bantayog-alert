import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { arrayUnion, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '../app/firebase'
import { recall, remember } from '../lib/remember'
import { useJobs } from './Jobs'
import { askPermission, pushPermission, pushToken } from '../services/push-client'

/** Can the office ring this phone when the app is closed? */
export type Reachable = 'checking' | 'yes' | 'not_asked' | 'denied' | 'not_possible' | 'broken'

interface Reach {
  state: Reachable
  /** Asks for the permission if needed, and tries again. */
  turnOn: () => void
}

const ReachContext = createContext<Reach>({ state: 'checking', turnOn: () => undefined })
export const useReach = () => useContext(ReachContext)

export const tokenStore = (uid: string) => `token:${uid}`

async function register(uid: string): Promise<Reachable> {
  const permission = await pushPermission()
  if (permission !== 'granted') return permission
  const token = await pushToken()
  // The office drops an address that failed once. Ask what it has, do not guess.
  const me = doc(db, 'responders', uid)
  const mine = (await getDoc(me)).data()
  const known: unknown = mine?.fcmTokens
  remember(tokenStore(uid), token)
  if (Array.isArray(known) && known.includes(token)) return 'yes'
  await updateDoc(me, {
    ...{ fcmTokens: arrayUnion(token), hasFcmToken: true },
    ...{ fcmTokenRegisteredAt: serverTimestamp(), updatedAt: Date.now() },
    // The rules refuse the whole write when somebody is not ready and no reason is saved.
    ...(mine?.availabilityStatus !== 'available' &&
      !mine?.availabilityReason && { availabilityReason: 'Off duty' }),
  })
  return 'yes'
}

export function ReachProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const [state, setState] = useState<Reachable>('checking')
  const { line } = useJobs()
  const isLive = useRef(false)
  const newest = useRef(0)

  const check = useCallback(() => {
    const mine = ++newest.current
    register(uid)
      .catch((err: unknown): Reachable => {
        console.error('[reach] the office cannot ring this phone', err)
        // Without a line nothing new can be asked. What was set up before still rings.
        return !isLive.current && recall(tokenStore(uid)) ? 'yes' : 'broken'
      })
      .then((found) => {
        // One that hung on a dead line must not speak over the one after it.
        if (mine === newest.current) setState(found)
      })
      .catch(console.error)
  }, [uid])

  // Again when the line is back. The browser itself does not notice a dead one.
  useEffect(() => {
    isLive.current = line === 'live'
    if (line !== 'checking') check()
  }, [line, check])

  useEffect(() => {
    // The permission can be changed in the phone's settings while the app is open.
    const onShow = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [check])

  const reach = useMemo(
    () => ({
      state,
      turnOn: () => {
        void askPermission()
          .catch((err: unknown) => {
            console.error('[reach] could not ask', err)
          })
          .then(check)
      },
    }),
    [state, check],
  )
  return <ReachContext.Provider value={reach}>{children}</ReachContext.Provider>
}
