import { useCallback, useEffect, useRef, useState } from 'react'
import type { Draft } from '../services/draft-store'
import { citizenOutbox } from '../services/citizen-outbox'
import { MAX_REJECTIONS } from '../services/outbox'
import { useOnlineStatus } from './useOnlineStatus'

export type SubmissionState =
  | 'idle'
  | 'submitting'
  | 'server_confirmed'
  | 'queued'
  | 'failed_retryable'
  | 'failed_terminal'

export interface UseSubmissionMachineOptions {
  draft: Draft
  onSuccess: (publicRef: string) => void
  onTerminal: () => void
}

export interface UseSubmissionMachineReturn {
  state: SubmissionState
  retryCount: number
  isOnline: boolean
  submit(): Promise<void>
  /** Skip the backoff wait and try again now (the "Try sending now" button). */
  retryNow: () => void
}

/** Server rejections allowed before the screen stops retrying. */
export const MAX_RETRIES = MAX_REJECTIONS

// Exponential backoff between automatic retries while this screen is open.
// Capped at 30s so a long flaky window doesn't push retries far apart.
// The app-wide outbox drainer keeps trying after the screen is closed.
const BACKOFF_BASE_MS = 2_000
const BACKOFF_CAP_MS = 30_000

export function backoffDelay(retryCount: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** retryCount, BACKOFF_CAP_MS)
}

/**
 * Drives the submission screen for one draft. The actual send lives in the
 * citizen outbox so a draft keeps being retried after this screen closes.
 */
export function useSubmissionMachine({
  draft,
  onSuccess,
  onTerminal,
}: UseSubmissionMachineOptions): UseSubmissionMachineReturn {
  const { isOnline } = useOnlineStatus()

  const [state, setState] = useState<SubmissionState>(() =>
    draft.retryCount >= MAX_RETRIES ? 'failed_terminal' : 'idle',
  )
  const [retryCount, setRetryCount] = useState(() => draft.retryCount)
  // Attempts in this session (network failures included), only for backoff.
  const attemptsRef = useRef(0)
  const isSendingRef = useRef(false)

  // Keep the latest callbacks without re-subscribing the retry effect.
  const onSuccessRef = useRef(onSuccess)
  const onTerminalRef = useRef(onTerminal)
  useEffect(() => {
    onSuccessRef.current = onSuccess
    onTerminalRef.current = onTerminal
  })

  const send = useCallback(async () => {
    if (isSendingRef.current) return
    isSendingRef.current = true
    setState('submitting')
    attemptsRef.current += 1
    try {
      const outcome = await citizenOutbox.sendDraft(draft.id)
      switch (outcome.kind) {
        case 'sent':
          setState('server_confirmed')
          onSuccessRef.current(outcome.publicRef)
          return
        case 'transient':
          setState('queued')
          return
        case 'rejected':
          setRetryCount(outcome.retryCount)
          if (outcome.retryCount >= MAX_RETRIES) {
            setState('failed_terminal')
            onTerminalRef.current()
          } else {
            setState('failed_retryable')
          }
          return
        case 'fatal':
        case 'missing':
          setRetryCount(MAX_RETRIES)
          setState('failed_terminal')
          onTerminalRef.current()
          return
      }
    } finally {
      isSendingRef.current = false
    }
  }, [draft.id])

  const submit = useCallback(async () => {
    if (state !== 'idle') return
    // Known offline: show "saved, will send" now instead of waiting on a
    // request that cannot succeed. The outbox drainer sends it later.
    if (!isOnline) {
      setState('queued')
      return
    }
    await send()
  }, [state, isOnline, send])

  const retryNow = useCallback(() => {
    if (state === 'queued' || state === 'failed_retryable') void send()
  }, [state, send])

  useEffect(() => {
    if (!isOnline) return
    if (state !== 'queued' && state !== 'failed_retryable') return
    const timer = setTimeout(
      () => {
        void send()
      },
      backoffDelay(Math.max(0, attemptsRef.current - 1)),
    )
    return () => {
      clearTimeout(timer)
    }
  }, [isOnline, state, send])

  return { state, retryCount, isOnline, submit, retryNow }
}
