import { Link } from 'react-router-dom'
import { Phone } from 'lucide-react'
import { useLive } from '../data/LiveData'
import { useTownContact } from '../data/useTownContact'
import { Getting } from '../ui/ui'

/** The town's own hotline, for the province and for the agencies it asks. */
export function CallTown({ townId, label }: { townId: string; label: string }) {
  const { scope } = useLive()
  const { value: contact, refused } = useTownContact(townId)
  if (refused) return null
  if (!contact) return <Getting>Getting the number of {label}…</Getting>
  const { hotline } = contact
  if (!hotline && scope.level === 'agency') {
    return (
      <p className="text-[14px] text-warn">
        {label} has no hotline saved here. Reach them by radio.
      </p>
    )
  }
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
      className="tnum inline-flex min-h-11 items-center gap-2 py-1 rounded-lg border border-line bg-raised px-3 text-[15px] font-semibold hover:bg-[#263043]"
    >
      <Phone size={16} className="shrink-0" aria-hidden="true" />
      <span className="flex flex-col leading-snug sm:flex-row sm:gap-1.5">
        <span>Call {label}</span> <span className="whitespace-nowrap">{hotline}</span>
      </span>
    </a>
  )
}
