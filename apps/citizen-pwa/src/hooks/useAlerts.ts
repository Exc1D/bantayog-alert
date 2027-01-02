import { useMemo, useSyncExternalStore } from 'react'
import { warningHeadline, warningLines, warningName } from '@bantayog/shared-validators'
import { subscribeAlerts, type ReadAlert } from '../services/firebase-web/firestore.js'
import { db, hasFirebaseConfig } from '../services/firebase.js'
import type { AlertDoc } from '@bantayog/shared-types'
import { useHomeBarangay } from './useHomeBarangay.js'
import { useHomeTown } from './useHomeTown.js'
import { useLanguage } from './useLanguage.js'

interface Known {
  alerts: readonly ReadAlert[]
  loading: boolean
  error: Error | null
  /** When the server last confirmed this list; null before the first answer. */
  checkedAt: number | null
}

const NOTHING_YET: Known = { alerts: [], loading: true, error: null, checkedAt: null }
const NOT_SET_UP: Known = { ...NOTHING_YET, loading: false }

/**
 * One list for the whole app. Every screen asks for it several times, and each question of
 * its own to the server is paid for, and starts as if nothing were known.
 */
let known = NOTHING_YET
let stop: (() => void) | undefined
const screens = new Set<() => void>()

function tell(next: Partial<Known>): void {
  known = { ...known, ...next, loading: false }
  screens.forEach((changed) => {
    changed()
  })
}

function start(): void {
  stop = subscribeAlerts(
    db(),
    (alerts) => {
      tell({ alerts, checkedAt: Date.now(), error: null })
    },
    (error) => {
      // The screen shows a generic, translated message; keep the cause here.
      console.error('[useAlerts] alert subscription failed:', error)
      // It is dead now. The next screen that opens asks again.
      stop = undefined
      tell({ error })
    },
  )
}

function listen(changed: () => void): () => void {
  if (!hasFirebaseConfig()) return () => undefined
  screens.add(changed)
  if (!stop) start()
  return () => {
    screens.delete(changed)
    if (screens.size > 0) return
    stop?.()
    stop = undefined
    known = NOTHING_YET
  }
}

const read = () => (hasFirebaseConfig() ? known : NOT_SET_UP)

export function useAlerts(): Omit<Known, 'alerts'> & { alerts: AlertDoc[] } {
  const { language } = useLanguage()
  const townId = useHomeTown()
  const barangay = useHomeBarangay()
  const { alerts, loading, error, checkedAt } = useSyncExternalStore(listen, read, read)

  const named = useMemo(
    () =>
      alerts.map(({ details, ...alert }): AlertDoc => {
        const { where, when, who } = warningLines(details, language)
        // Once it is over, until when it would have been only confuses.
        const facts = [where, alert.overNote === undefined ? when : undefined, who]
        return {
          ...alert,
          title: warningHeadline(
            alert.title || warningName(alert.kind ?? 'other', language),
            details,
            language,
            // Another town can have a barangay of the same name.
            townId && alert.municipalityIds?.includes(townId) ? barangay : undefined,
          ),
          facts: facts.filter((one) => one !== undefined),
          ...(details.barangays.length > 0 && { barangays: details.barangays }),
        }
      }),
    [alerts, language, townId, barangay],
  )
  return { alerts: named, loading, error, checkedAt }
}
