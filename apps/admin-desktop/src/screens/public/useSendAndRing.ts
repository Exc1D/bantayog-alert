import { useCallback } from 'react'
import { count } from '../../lib/words'
import { useNotices } from '../../ui/Notices'

const TELL_THEM = 'Call the barangays or use the siren.'

/** People who have the app closed hear nothing. Then somebody has to tell them in another way. */
export function useSendAndRing() {
  const { done, warned } = useNotices()
  return useCallback(
    async (
      said: string,
      run: (action: () => Promise<unknown>) => Promise<boolean>,
      send: () => Promise<{ rang?: boolean; phones?: number }>,
    ) => {
      let answer: { rang?: boolean; phones?: number } = {}
      const isSent = await run(async () => {
        answer = await send()
      })
      if (!isSent) return false
      const { rang, phones } = answer
      if (rang === false) warned(`It is in the app, but the phones did not ring. ${TELL_THEM}`)
      else if (phones === 0) {
        warned(`It is in the app, but nobody there lets their phone ring yet. ${TELL_THEM}`)
      } else if (phones !== undefined) {
        done(`${said} ${count(phones, 'phone')} ${phones === 1 ? 'rings' : 'ring'} for it.`)
      }
      return true
    },
    [done, warned],
  )
}
