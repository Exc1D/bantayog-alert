import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { reconnect } from '../data/useLine'
import { useNotices } from '../ui/Notices'
import { Button } from '../ui/ui'

const PATIENCE_MS = 10_000

/** Before the first answer nothing is known, and nothing may look calm. */
export function NotLoaded({
  doing = 'Getting the latest reports…',
  onRetry = reconnect,
}: {
  doing?: string
  onRetry?: () => Promise<void>
}) {
  const notices = useNotices()
  const [tries, setTries] = useState(0)
  const [slowTry, setSlowTry] = useState(-1)
  useEffect(() => {
    const timer = setTimeout(() => {
      setSlowTry(tries)
    }, PATIENCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [tries])
  return (
    <main id="main-content" className="grid flex-1 place-items-center px-6 text-center">
      {slowTry === tries ? (
        <div role="alert" className="max-w-md">
          <WifiOff size={40} className="mx-auto text-warn" aria-hidden="true" />
          <h1 className="mt-3 text-[22px] font-bold">We cannot reach the server.</h1>
          <p className="mt-1 text-[17px] text-soft">
            There may be reports you cannot see. Use radio or phone. This page keeps trying.
          </p>
          <Button
            look="act"
            big
            className="mt-5"
            onClick={() => {
              setTries(tries + 1)
              onRetry().catch(notices.failed)
            }}
          >
            Try again
          </Button>
        </div>
      ) : (
        <p role="status" className="text-soft">
          {doing}
        </p>
      )}
    </main>
  )
}
