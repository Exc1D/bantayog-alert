import { useCallback } from 'react'
import { useNotices } from '../../ui/Notices'

/** People who have the app closed hear nothing. Then somebody has to tell them in another way. */
export function useSendAndRing() {
  const { warned } = useNotices()
  return useCallback(
    async (
      run: (action: () => Promise<unknown>) => Promise<boolean>,
      send: () => Promise<{ rang?: boolean }>,
    ) => {
      let rang: boolean | undefined
      const isSent = await run(async () => {
        ;({ rang } = await send())
      })
      if (isSent && rang === false) {
        warned(
          'It is in the app, but the phones did not ring. Call the barangays or use the siren.',
        )
      }
      return isSent
    },
    [warned],
  )
}
