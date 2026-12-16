import { useState, useEffect, useCallback, useRef } from 'react'

const GPS_TIMEOUT_MS = 10_000

export interface UseGpsLocationResult {
  location: { lat: number; lng: number } | null
  locationMethod: 'gps' | 'manual' | null
  isLoading: boolean
  locationError: string | null
  attemptGps: () => Promise<void>
  resetGps: () => void
  setLocationMethod: (method: 'gps' | 'manual' | null) => void
}

function readPosition(): Promise<GeolocationPosition> {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    // Some in-app browsers (e.g. Facebook Messenger) never fire the error
    // callback even when `timeout` is set, so we add our own hard deadline.
    const hardDeadline = setTimeout(() => {
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      reject({ code: 3, message: 'Location timed out' })
    }, GPS_TIMEOUT_MS)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        clearTimeout(hardDeadline)
        resolve(position)
      },
      (error) => {
        clearTimeout(hardDeadline)
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        reject(error)
      },
      { enableHighAccuracy: true, timeout: GPS_TIMEOUT_MS },
    )
  })
}

const GPS_ERROR_MESSAGES: Partial<Record<number, string>> = {
  1: 'Location access denied. Choose municipality manually.',
  2: 'Location unavailable. Choose municipality manually.',
  3: 'Location timed out. Choose municipality manually.',
}

function describeGpsError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? (err as GeolocationPositionError).code
      : undefined
  return (
    (code === undefined ? undefined : GPS_ERROR_MESSAGES[code]) ??
    'Could not get location. Choose municipality manually.'
  )
}

/**
 * GPS location acquisition with fallback to manual entry.
 *
 * - `location` / `locationMethod` — set when GPS resolves successfully
 * - `isLoading` — true while waiting for navigator.geolocation
 * - `locationError` — human-readable message on failure; triggers manual mode
 * - `attemptGps()` — retry GPS on demand
 * - `resetGps()` — clear location state (e.g. when user switches input method)
 */
export function useGpsLocation(autoAttemptOnMount = false): UseGpsLocationResult {
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null)
  const [locationMethod, setLocationMethod] = useState<'gps' | 'manual' | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [locationError, setLocationError] = useState<string | null>(null)
  // Each attempt's id. resetGps and a newer attempt move it on, so a fix that
  // lands after the reporter chose a municipality cannot overwrite that choice.
  const attemptRef = useRef(0)

  const attemptGps = useCallback(async () => {
    const attempt = ++attemptRef.current
    const isCurrent = () => attempt === attemptRef.current
    setLocationError(null)
    setIsLoading(true)
    try {
      // Some WebViews and older browsers lack the geolocation API
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      if (!navigator.geolocation) {
        setLocationError('GPS not supported on this device.')
        setLocationMethod('manual')
        return
      }
      const pos = await readPosition()
      if (!isCurrent()) return
      setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      setLocationMethod('gps')
    } catch (err: unknown) {
      console.error('[useGpsLocation] attemptGps failed:', err)
      if (!isCurrent()) return
      setLocationError(describeGpsError(err))
      setLocationMethod('manual')
    } finally {
      if (isCurrent()) setIsLoading(false)
    }
  }, [])

  const resetGps = useCallback(() => {
    attemptRef.current += 1
    setIsLoading(false)
    setLocation(null)
    setLocationMethod(null)
    setLocationError(null)
  }, [])

  const hasAutoAttemptedRef = useRef(false)

  useEffect(() => {
    if (autoAttemptOnMount && !hasAutoAttemptedRef.current) {
      hasAutoAttemptedRef.current = true
      void attemptGps()
    }
  }, [autoAttemptOnMount, attemptGps])

  return {
    location,
    locationMethod,
    isLoading,
    locationError,
    attemptGps,
    resetGps,
    setLocationMethod,
  }
}
