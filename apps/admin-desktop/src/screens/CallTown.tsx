import { Link } from 'react-router-dom'
import { Phone } from 'lucide-react'
import { useTownContact } from '../data/useTownContact'

/** The town's own hotline, for the province. */
export function CallTown({ townId, label }: { townId: string; label: string }) {
  const contact = useTownContact(townId)
  if (!contact) return null
  const { hotline } = contact
  if (!hotline) {
    return (
      <Link to="/public?show=hotline" className="text-[14px] text-warn underline">
        No hotline saved for {label}. Add it
      </Link>
    )
  }
  return (
    <a
      href={`tel:${hotline}`}
      className="tnum inline-flex min-h-11 items-center whitespace-nowrap gap-2 rounded-lg border border-line bg-raised px-3 text-[15px] font-semibold hover:bg-[#263043]"
    >
      <Phone size={16} aria-hidden="true" />
      <span>
        Call<span className="sr-only sm:not-sr-only"> {label}</span> {hotline}
      </span>
    </a>
  )
}
