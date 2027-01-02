import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ClipboardList } from 'lucide-react'
import { useLive } from '../data/LiveData'
import { useOffices } from '../data/useOffices'
import { usePhonesReady } from '../data/usePhonesThatRing'
import { useTownInfo } from '../data/useTownInfo'
import type { OfficeAccount } from '../lib/offices'
import { gapsOf } from '../lib/readiness'
import { TOWNS, townName } from '../lib/scope'
import { Getting } from '../ui/ui'

/** What every town still has to set up. It is found out here, and not in the storm. */
export function Readiness() {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <details
      className="mt-8 rounded-xl border border-line bg-panel p-4"
      onToggle={(e) => {
        setIsOpen(e.currentTarget.open)
      }}
    >
      <summary className="cursor-pointer">
        <ClipboardList size={20} className="inline align-text-bottom" aria-hidden="true" />{' '}
        <strong className="text-[17px]">Before the next storm</strong>{' '}
        <span className="text-soft">What each town still has to set up</span>
      </summary>
      {isOpen && <AllTowns />}
    </details>
  )
}

function AllTowns() {
  const { stale } = useLive()
  const offices = useOffices()
  const { value: phones, failing } = usePhonesReady()
  const isLost = stale || offices.failed
  if (isLost || !offices.ready) {
    return <Getting>{isLost ? 'We cannot see this right now.' : 'Looking at every town…'}</Getting>
  }
  return (
    <ul className="mt-3 divide-y divide-line">
      {failing && (
        <li className="py-2 font-semibold text-warn">
          We do not know right now in which towns phones can ring.
        </li>
      )}
      {TOWNS.map(({ id }) => (
        <TownGaps key={id} townId={id} offices={offices.items} phones={phones?.towns[id]} />
      ))}
    </ul>
  )
}

function TownGaps({
  townId,
  offices,
  phones,
}: {
  townId: string
  offices: OfficeAccount[]
  phones: number | undefined
}) {
  const { responders, townsSeen } = useLive()
  const info = useTownInfo(townId)
  return (
    <li className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
      <h3 className="basis-44 font-bold">{townName(townId)}</h3>
      {info ? (
        <Gaps gaps={gapsOf(townId, info, { offices, responders, townsSeen, phones })} />
      ) : (
        <Getting>Looking…</Getting>
      )}
    </li>
  )
}

function Gaps({ gaps }: { gaps: ReturnType<typeof gapsOf> }) {
  if (gaps.length === 0) {
    return (
      <p className="flex items-center gap-1.5 text-good">
        <Check size={18} aria-hidden="true" /> Nothing is missing
      </p>
    )
  }
  return (
    <ul className="flex min-w-0 flex-1 basis-64 flex-wrap gap-x-6">
      {gaps.map(({ text, to }) => (
        <li key={text}>
          <Link to={to} className="inline-flex min-h-11 items-center text-warn underline">
            {text}
          </Link>
        </li>
      ))}
    </ul>
  )
}
