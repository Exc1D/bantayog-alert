import { useEffect, useRef } from 'react'
import { ref, set } from 'firebase/database'
import { doc, setDoc } from 'firebase/firestore'
import { useAuth } from '@bantayog/shared-ui'
import { rtdb, db } from '../app/firebase'
import { startTracking, stopTracking, getBatteryPercentage } from '../services/telemetry-client'
import { responderTelemetryPayloadSchema } from '@bantayog/shared-validators'
import { setPlaceSent, usePlaceTries } from '../data/place-sent'
import type { TelemetryLocation } from '../services/telemetry-client'

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? 'unknown'

function deriveMotionState(speed: number | null): 'moving' | 'walking' | 'still' | 'unknown' {
  if (speed === null) return 'unknown'
  if (speed >= 2.5) return 'moving'
  if (speed >= 0.5) return 'walking'
  return 'still'
}

function getIntervalMs(
  motionState: 'moving' | 'walking' | 'still' | 'unknown',
  batteryLow: boolean,
): number {
  let base: number
  switch (motionState) {
    case 'moving':
      base = 15_000
      break
    case 'walking':
      base = 30_000
      break
    case 'still':
      base = 120_000
      break
    case 'unknown':
      base = 30_000
      break
  }
  return batteryLow ? Math.min(base * 2, 120_000) : base
}

export function useResponderTelemetry(
  uid: string | undefined,
  /** The job they are on, or were on when they pressed SOS. None: nothing is sent. */
  dispatchId: string | undefined,
) {
  const { claims } = useAuth()
  const tries = usePlaceTries()
  const lastWriteRef = useRef<number>(0)

  useEffect(() => {
    lastWriteRef.current = 0

    if (!uid || !dispatchId) {
      return
    }

    let cancelled = false

    const handleLocation = (loc: TelemetryLocation) => {
      if (cancelled) return

      void (async () => {
        const motionState = deriveMotionState(loc.speed)
        let batteryPct: number
        try {
          batteryPct = await getBatteryPercentage()
        } catch {
          batteryPct = 100
        }
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        if (cancelled) return
        const batteryLow = batteryPct < 20
        const intervalMs = getIntervalMs(motionState, batteryLow)
        const now = Date.now()

        if (now - lastWriteRef.current < intervalMs) {
          return
        }
        lastWriteRef.current = now

        const telemetryStatus: 'active' | 'degraded' = batteryLow ? 'degraded' : 'active'
        const payload = {
          capturedAt: loc.capturedAt,
          lat: loc.lat,
          lng: loc.lng,
          accuracy: loc.accuracy,
          batteryPct,
          motionState,
          appVersion: APP_VERSION,
          telemetryStatus,
        }

        try {
          const validated = responderTelemetryPayloadSchema.parse(payload)
          // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
          if (cancelled) return
          await set(ref(rtdb, `responder_locations/${uid}`), validated)
          setPlaceSent({ at: Date.now(), isRefused: false })
          // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
          if (cancelled) return
          try {
            await setDoc(doc(db, 'responders', uid), { lastTelemetryAt: now }, { merge: true })
          } catch (fsErr: unknown) {
            console.error(
              '[useResponderTelemetry] Firestore lastTelemetryAt write failed (RTDB updated):',
              { uid, now, error: fsErr },
            )
          }

          // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
          if (cancelled) return
          // Fire-and-forget metadata write for projection job
          const municipalityId = claims?.municipalityId
          const agencyId = claims?.agencyId
          if (typeof municipalityId === 'string' && typeof agencyId === 'string') {
            set(ref(rtdb, `responder_index/${uid}`), { municipalityId, agencyId }).catch(
              (err: unknown) => {
                console.error('[useResponderTelemetry] responder_index write failed:', err)
              },
            )
          }
        } catch (err: unknown) {
          console.error('[useResponderTelemetry] write failed:', err)
        }
      })()
    }

    const onRefused = () => {
      setPlaceSent({ isRefused: true })
    }
    void startTracking(handleLocation, onRefused).catch((err: unknown) => {
      console.error('[useResponderTelemetry] startTracking failed:', err)
    })

    return () => {
      cancelled = true
      // Without the listener it does not know who left, and the GPS runs on.
      void stopTracking(handleLocation)
    }
  }, [uid, dispatchId, claims, tries])
}
