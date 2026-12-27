import { Phone } from 'lucide-react'
import { useReporterContact } from '../../hooks/useReporterContact'
import { phoneNumber } from '../../lib/words'
import { Getting } from '../../ui/ui'

export function Reporter({ incidentId }: { incidentId: string }) {
  const { value: phone, refused } = useReporterContact(incidentId)
  if (refused) return null
  if (phone === undefined) return <Getting>Getting the citizen’s number…</Getting>
  if (phone === null) return <p className="text-[14px] text-quiet">The caller left no number.</p>
  return (
    <a
      href={`tel:${phone}`}
      className="tnum inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-4 font-semibold hover:bg-[#263043]"
    >
      <Phone size={18} aria-hidden="true" /> Call the citizen: {phoneNumber(phone)}
    </a>
  )
}
