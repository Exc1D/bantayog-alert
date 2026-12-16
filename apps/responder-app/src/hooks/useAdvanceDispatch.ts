import { httpsCallable } from 'firebase/functions'
import { functions } from '../app/firebase'
import type { DispatchStatus } from '@bantayog/shared-types'
import type { AdvanceDispatchRequest, AdvanceDispatchTarget } from '@bantayog/shared-validators'
import { useRef } from 'react'
import { useCallableAction } from './useCallableAction'

export function useAdvanceDispatch(dispatchId: string) {
  const { run, loading, error, keyRef } = useCallableAction('useAdvanceDispatch', dispatchId)
  // What the current key was issued for: the step and, for "resolved", the
  // summary. The server binds a key to its exact payload.
  const payloadIdRef = useRef<string | null>(null)

  async function advance(to: AdvanceDispatchTarget, extras?: { resolutionSummary?: string }) {
    // One key per payload. A retry of the same step reuses its key so the
    // server can dedupe it; a different step, or an edited resolution summary,
    // must never inherit an earlier attempt's key, failed or not: the server
    // rejects a reused key with a different payload, and the responder could
    // not advance until they reloaded.
    const payloadId = `${to}\n${extras?.resolutionSummary ?? ''}`
    if (payloadIdRef.current !== payloadId) {
      payloadIdRef.current = payloadId
      keyRef.current = crypto.randomUUID()
    }
    await run(async ({ idempotencyKey }) => {
      if (to === 'resolved' && !extras?.resolutionSummary) {
        throw new Error('resolutionSummary_required')
      }
      const advanceDispatch = httpsCallable<AdvanceDispatchRequest, { status: DispatchStatus }>(
        functions,
        'advanceDispatch',
      )
      const payload: AdvanceDispatchRequest = { dispatchId, to, idempotencyKey }
      if (typeof extras?.resolutionSummary === 'string') {
        payload.resolutionSummary = extras.resolutionSummary
      }
      await advanceDispatch(payload)
      // Each step (en_route → on_scene → resolved) is a distinct action and needs its own key.
      keyRef.current = crypto.randomUUID()
    })
  }

  return { advance, loading, error }
}
