/**
 * Safe haptic feedback utility.
 * Wraps `navigator.vibrate` with feature-detection and reduced-motion awareness.
 * Falls back to no-op on unsupported platforms (desktop / iOS WebKit sans permission).
 * Patterns are tuned to matched UI intent: light for confirmation, medium for action,
 * heavy/error for attention.  Source: RevealSheet patterns + video-lesson haptics advice.
 */

import { useReducedMotion } from '../hooks/useReducedMotion'

// iOS Safari has no navigator.vibrate even though the DOM types always declare it.
function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return
  navigator.vibrate(pattern)
}

const NO_HAPTICS = {
  light: () => undefined,
  medium: () => undefined,
  heavy: () => undefined,
  success: () => undefined,
  queued: () => undefined,
}

const HAPTICS = {
  /** Quick confirmation tick — after selecting a type, closing a panel */
  light: () => {
    vibrate(20)
  },
  /** Medium feedback — button presses, toggles, alerts opened */
  medium: () => {
    vibrate([30])
  },
  /** Heavy / error pattern — network failure, blocked action, max out */
  heavy: () => {
    vibrate([30, 60, 30])
  },
  /** Success pattern — report submitted, draft saved */
  success: () => {
    vibrate([15, 80, 25])
  },
  /** Queued pattern — a submit is being retried in background */
  queued: () => {
    vibrate([30])
  },
}

/** Haptics that stay silent when the user prefers reduced motion. */
export function useHaptics() {
  return useReducedMotion() ? NO_HAPTICS : HAPTICS
}
