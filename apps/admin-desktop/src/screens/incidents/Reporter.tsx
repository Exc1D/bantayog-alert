import { useState } from 'react'
import { Phone } from 'lucide-react'
import { useReporterContact } from '../../hooks/useReporterContact'
import { setCallerNumber } from '../../data/actions'
import { phoneNumber } from '../../lib/words'
import { useAction } from '../../ui/Notices'
import { Button, Getting } from '../../ui/ui'
import { NumberDialog } from './NumberDialog'

/** In an emergency a call is the fastest way to know more. Writing is for when it does not get through. */
export function Reporter({
  incidentId,
  isNext = false,
}: {
  incidentId: string
  /** Calling them is what has to happen now. */
  isNext?: boolean
}) {
  const { value: phone, before, refused } = useReporterContact(incidentId)
  const [isOpen, setIsOpen] = useState(false)
  const [busy, run] = useAction()
  if (refused) return null
  if (phone === undefined) return <Getting>Getting the citizen’s number…</Getting>
  return (
    <>
      {phone ? (
        <a
          href={`tel:${phone}`}
          className={`tnum inline-flex min-h-11 items-center gap-2 rounded-lg px-4 font-semibold ${isNext ? 'bg-act text-white' : 'border border-line bg-raised hover:bg-[#263043]'}`}
        >
          <Phone size={18} aria-hidden="true" /> Call the citizen: {phoneNumber(phone)}
        </a>
      ) : before ? (
        <p className="tnum flex flex-wrap items-center gap-x-3 text-soft">
          A wrong number was taken out: {phoneNumber(before)}
          <Button
            busy={busy}
            onClick={() => {
              void run(() => setCallerNumber(incidentId, before), 'The number is back.')
            }}
          >
            Put it back
          </Button>
        </p>
      ) : (
        <p className="text-[14px] text-quiet">The caller left no number.</p>
      )}
      {/* Where a call is the next step, nothing stands in its way. */}
      {!isNext && (
        <Button
          look="bare"
          className="px-1"
          onClick={() => {
            setIsOpen(true)
          }}
        >
          {phone ? 'Wrong number?' : before ? 'Write the right one' : 'Write it down'}
        </Button>
      )}
      {isOpen && (
        <NumberDialog
          incidentId={incidentId}
          phone={phone}
          before={before}
          onClose={() => {
            setIsOpen(false)
          }}
        />
      )}
    </>
  )
}
