import { Smartphone } from 'lucide-react'
import { usePhonesThatRing } from '../../data/usePhonesThatRing'
import { useLive } from '../../data/LiveData'
import { count } from '../../lib/words'

const TELL_THEM = 'Call the barangays or use the siren.'

const canRing = (phones: number) => `${count(phones, 'phone')} can ring`
const notKnown = (phones: 'counting' | 'unknown') =>
  phones === 'counting'
    ? 'Counting the phones that can ring…'
    : `We do not know how many phones can ring. ${TELL_THEM}`

/** Read before it is sent: whoever believes that all were warned calls nobody. */
export function WhoHearsIt({ townIds }: { townIds: string[] }) {
  const phones = usePhonesThatRing(townIds)
  const isWarning = phones === 0 || phones === 'unknown'
  return (
    <p role="status" className={`mt-3 font-semibold ${isWarning ? 'text-warn' : ''}`}>
      {typeof phones === 'string'
        ? notKnown(phones)
        : phones === 0
          ? `Nobody there lets their phone ring yet. ${TELL_THEM}`
          : `${canRing(phones)} for it. Others see it only when they open the app, so call the barangays too.`}
    </p>
  )
}

/** On a calm day this can still be changed. */
export function PhonesInTown() {
  const { scope } = useLive()
  const phones = usePhonesThatRing(scope.level === 'town' ? [scope.townId] : [])
  const isWarning = phones === 0 || phones === 'unknown'
  return (
    <p className="mb-4 flex items-start gap-2 text-soft">
      <Smartphone size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        <strong className={isWarning ? 'text-warn' : 'text-ink'}>
          {typeof phones === 'string'
            ? notKnown(phones)
            : `${canRing(phones)} when you warn the public.`}
        </strong>{' '}
        For more, ask people to open the citizen app, go to Alerts and tap “Yes, let it ring”.
      </span>
    </p>
  )
}
