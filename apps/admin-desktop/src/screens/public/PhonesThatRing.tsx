import { Smartphone } from 'lucide-react'
import { usePhonesThatRing } from '../../data/usePhonesThatRing'
import { useLive } from '../../data/LiveData'
import { count } from '../../lib/words'

const TELL_THEM = 'Call the barangays or use the siren.'

/** Read before it is sent: whoever believes that all were warned calls nobody. */
export function WhoHearsIt({ townIds }: { townIds: string[] }) {
  const phones = usePhonesThatRing(townIds)
  if (phones === undefined) return null
  return phones === 0 ? (
    <p className="mt-3 font-semibold text-warn">
      Nobody there lets their phone ring yet. {TELL_THEM}
    </p>
  ) : (
    <p className="mt-3 font-semibold">
      {count(phones, 'phone')} {phones === 1 ? 'rings' : 'ring'} for it. Others see it only when
      they open the app, so call the barangays too.
    </p>
  )
}

/** On a calm day this can still be changed. */
export function PhonesInTown() {
  const { scope } = useLive()
  const phones = usePhonesThatRing(scope.level === 'town' ? [scope.townId] : [])
  if (phones === undefined) return null
  return (
    <p className="mb-4 flex items-start gap-2 text-soft">
      <Smartphone size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        <strong className="text-ink">
          {count(phones, 'phone')} {phones === 1 ? 'rings' : 'ring'} when you warn the public.
        </strong>{' '}
        For more, ask people to open the citizen app, go to Alerts and tap “Yes, let it ring”.
      </span>
    </p>
  )
}
