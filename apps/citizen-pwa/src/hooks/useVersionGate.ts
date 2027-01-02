import { useState, useEffect } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import type { MinAppVersionDoc, UpdateUrlsDoc } from '@bantayog/shared-types'
import { semverLt } from '@bantayog/shared-validators'
import { hasFirebaseConfig, db } from '../services/firebase.js'

export function useVersionGate() {
  const [blocked, setBlocked] = useState(false)
  const [updateUrl, setUpdateUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!hasFirebaseConfig()) return

    const unsubMin = onSnapshot(doc(db(), 'system_config', 'min_app_version'), {
      next: (snap) => {
        if (!snap.exists()) {
          setBlocked(false)
          return
        }
        const data = snap.data() as MinAppVersionDoc
        if (typeof data.citizen !== 'string') {
          console.error('[VersionGate] Invalid min_app_version document shape')
          setBlocked(false)
          return
        }
        setBlocked(semverLt(__APP_VERSION__, data.citizen))
      },
      error: (err) => {
        console.error('[VersionGate] Failed to listen to min_app_version:', err)
        // Not knowing is no proof that the app is too old, and nobody may be kept from
        // calling for help because a read failed, or the server is over its limit for the day.
      },
    })

    const unsubUrls = onSnapshot(doc(db(), 'system_config', 'update_urls'), {
      next: (snap) => {
        if (!snap.exists()) return
        const data = snap.data() as UpdateUrlsDoc
        setUpdateUrl(data.citizen || null)
      },
      error: (err) => {
        console.error('[VersionGate] Failed to listen to update_urls:', err)
      },
    })

    return () => {
      unsubMin()
      unsubUrls()
    }
  }, [])

  return { blocked, updateUrl }
}
