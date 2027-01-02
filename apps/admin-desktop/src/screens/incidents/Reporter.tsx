import { Phone } from 'lucide-react'
import { useReporterContact } from '../../hooks/useReporterContact'
import { phoneNumber } from '../../lib/words'
import { Getting } from '../../ui/ui'

/** In an emergency a call is the fastest way to know more. Writing is for when it does not get through. */
export function Reporter({
  incidentId,
  isNext = false,
}: {
  incidentId: string
  /** Calling them is what has to happen now. */
  isNext?: boolean
}) {
  const { value: phone, refused } = useReporterContact(incidentId)
  if (refused) return null
  if (phone === undefined) return <Getting>Getting the citizen’s number…</Getting>
  if (phone === null) return <p className="text-[14px] text-quiet">The caller left no number.</p>
  return (
    <a
      href={`tel:${phone}`}
      className={`tnum inline-flex min-h-11 items-center gap-2 rounded-lg px-4 font-semibold ${isNext ? 'bg-act text-white' : 'border border-line bg-raised hover:bg-[#263043]'}`}
    >
      <Phone size={18} aria-hidden="true" /> Call the citizen: {phoneNumber(phone)}
    </a>
  )
}
