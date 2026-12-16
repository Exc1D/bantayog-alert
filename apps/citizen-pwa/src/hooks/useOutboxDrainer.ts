import { useEffect } from 'react'
import { citizenOutbox } from '../services/citizen-outbox'

const DRAIN_INTERVAL_MS = 30_000

/**
 * Keeps sending queued reports for as long as the app is open: on start, when
 * the browser regains a network, when the app returns to the foreground, and
 * every 30s (navigator.onLine is unreliable behind captive portals, so the
 * timer is the backstop). Each drain is cheap when the outbox is empty.
 */
export function useOutboxDrainer(drain: () => Promise<unknown> = citizenOutbox.drain): void {
  useEffect(() => {
    let running = false
    const run = () => {
      if (running) return
      running = true
      drain()
        .catch((err: unknown) => {
          console.warn('[outbox] drain failed', err)
        })
        .finally(() => {
          running = false
        })
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') run()
    }

    run()
    const interval = setInterval(run, DRAIN_INTERVAL_MS)
    window.addEventListener('online', run)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(interval)
      window.removeEventListener('online', run)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [drain])
}
