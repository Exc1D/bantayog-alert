import { httpsCallable } from 'firebase/functions'
import { functions } from '../app/firebase'
import type { DispatchStatus } from '@bantayog/shared-types'
import type { AdvanceDispatchRequest, AdvanceDispatchTarget } from '@bantayog/shared-validators'
import { useRef } from 'react'
import { useCallableAction } from './useCallableAction'

export function useAdvanceDispatch(dispatchId: string) {
  const { run, loading, error, keyRef } = useCallableAction('useAdvanceDispatch', dispatchId)
  const targetRef = useRef<AdvanceDispatchTarget | null>(null)

  async function advance(to: AdvanceDispatchTarget, extras?: { resolutionSummary?: string }) {
    // One key per step. A retry of the same step reuses its key so the server
    // can dedupe it; a different step must never inherit an earlier attempt's
    // key, failed or not: the server rejects a reused key with a different
    // payload, and the responder could not advance until they reloaded.
    if (targetRef.current !== to) {
      targetRef.current = to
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
