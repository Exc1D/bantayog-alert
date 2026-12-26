import { useState } from 'react'
import type { MyReport } from '../components/MapTab/types.js'
import { cancelReport } from '../services/callables.js'
import { deleteReport } from '../services/localForageReports.js'
import { useLanguage } from './useLanguage.js'
import { useToast } from './useToast.js'

/** Taking a report back, with the "are you sure?" step. The map and the tracking page share it. */
export function useWithdrawReport(onDone?: () => void): {
  /** The report the person is being asked about. */
  asking: MyReport | null
  ask: (report: MyReport) => void
  cancel: () => void
  confirm: () => Promise<void>
} {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [asking, setAsking] = useState<MyReport | null>(null)

  async function confirm(): Promise<void> {
    if (!asking?.id) return
    const { id, publicRef } = asking
    setAsking(null)
    try {
      await cancelReport(id)
      toast(t('withdraw.done'), 'success')
    } catch (err: unknown) {
      console.error('[withdraw] withdrawing the report failed:', err)
      toast(t('withdraw.failed'), 'error')
      return
    }
    try {
      await deleteReport(publicRef)
    } catch (err: unknown) {
      console.warn('[withdraw] could not remove the saved copy:', publicRef, err)
    }
    onDone?.()
  }

  return {
    asking,
    ask: setAsking,
    cancel: () => {
      setAsking(null)
    },
    confirm,
  }
}
