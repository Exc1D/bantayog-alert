import { setDuty } from '../../data/actions'
import { useLive } from '../../data/LiveData'
import { agencyCode, type Responder } from '../../lib/incidents'
import { useAction } from '../../ui/Notices'
import { Button } from '../../ui/ui'

/** Only their own office knows whether they are at work. */
export function useOwnDuty({ agencyId }: Responder) {
  const { scope, agencies } = useLive()
  const code = agencyCode(agencies.get(agencyId), agencyId)
  return { code, isOurs: scope.level !== 'town' || code === 'MDRRMO' }
}

const LABEL = { available: 'Take off duty', busy: 'Mark as ready', off_duty: 'Put on duty' }

export function DutyButton({ responder }: { responder: Responder }) {
  const { code, isOurs } = useOwnDuty(responder)
  const [busy, run] = useAction()
  const ready = responder.availability === 'available'
  if (!isOurs) {
    return (
      <span className="self-center px-2 text-[14px] text-quiet">
        {ready ? `On duty, set by ${code}` : `${code} sets their duty`}
      </span>
    )
  }
  return (
    <Button
      busy={busy}
      onClick={() => {
        void run(
          () => setDuty(responder.uid, !ready),
          `${responder.name} is ${ready ? 'off duty' : 'ready to go'}.`,
        )
      }}
    >
      {LABEL[responder.availability]}
    </Button>
  )
}
