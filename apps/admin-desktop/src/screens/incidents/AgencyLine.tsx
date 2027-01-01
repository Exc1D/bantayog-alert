import { Phone } from 'lucide-react'
import { useLive } from '../../data/LiveData'
import { useNow } from '../../data/useNow'
import { agencyCode } from '../../lib/incidents'
import { AT_DESK_MS } from '../../lib/troubles'
import { ago } from '../../lib/words'

/** Why nobody there may read it. Null when somebody will, and while we do not know. */
function useNobodyThere(agencyId: string, short: string): string | null {
  const { agenciesSeen } = useLive()
  const now = useNow(60_000)
  if (!agenciesSeen) return null
  const seen = agenciesSeen[agencyId]
  if (seen === undefined) return `We have not seen anyone at ${short} open this app.`
  return now - seen < AT_DESK_MS
    ? null
    : `Nobody at ${short} has this app open. Last seen ${ago(seen, now)}.`
}

/** Whoever did not answer on the screen may still pick up the phone. */
export function CallAgency({ agencyId }: { agencyId: string }) {
  const agency = useLive().agencies.get(agencyId)
  if (!agency?.phone) return null
  return (
    <a
      href={`tel:${agency.phone.replace(/[^+\d]/g, '')}`}
      className="tnum inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-raised px-3 font-semibold hover:bg-[#263043]"
    >
      <Phone size={16} className="shrink-0" aria-hidden="true" />
      Call {agencyCode(agency, agencyId)} <span className="whitespace-nowrap">{agency.phone}</span>
    </a>
  )
}

/** A request on an empty desk helps nobody: whoever asks has to know that, and whom to call. */
export function NobodyThere({ agencyId }: { agencyId: string }) {
  const agency = useLive().agencies.get(agencyId)
  const short = agencyCode(agency, agencyId)
  const why = useNobodyThere(agencyId, short)
  if (!agency || !why) return null
  const { phone } = agency
  return (
    <div role="note" className="basis-full rounded-lg bg-warn/15 p-3 text-[15px]">
      <p>
        <strong>{why}</strong>{' '}
        {phone
          ? 'Call them too.'
          : 'No number is saved for them. Reach them by radio. The province can add the number under Offices.'}
      </p>
      <div className="mt-2 empty:hidden">
        <CallAgency agencyId={agencyId} />
      </div>
    </div>
  )
}
