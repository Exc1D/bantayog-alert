import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Copy, Video } from 'lucide-react'
import { peopleAtRisk, placeLine, typeName } from '../../lib/words'
import type { LifeSafety, What } from '../../lib/incidents'
import { DangerWord, TypeIcon } from '../../ui/ui'
import { PlaceNotSure } from './PlaceNotSure'

interface QueueRow extends What {
  id: string
  lifeSafety?: LifeSafety
  /** Right-hand time, already in words. */
  when: string
  /** What is happening, when nothing is wrong. */
  note?: string | undefined
  problem?: string | null
  unread?: boolean
  /** What they say about it now. */
  says?: ReactNode
  /** What a citizen wrote, in their words. */
  words?: ReactNode
  /** A team there can be watched now. */
  hasCamera?: boolean
}

export function QueueGroup({
  title,
  hint,
  count,
  children,
}: {
  title: string
  hint: string
  count: number
  children: ReactNode
}) {
  if (count === 0) return null
  return (
    <section aria-label={title} className="mb-5">
      <div className="mb-1.5 flex items-baseline gap-2 px-1">
        <h2 className="shrink-0 text-[15px] font-bold">{title}</h2>
        <span className="tnum text-[15px] font-bold text-soft">{count}</span>
        <span className="truncate text-[13px] text-quiet">{hint}</span>
      </div>
      <ul className="space-y-1.5">{children}</ul>
    </section>
  )
}

/** Reports that look the same as the card above, one tap away. */
export function Alike({
  count,
  open,
  onToggle,
}: {
  count: number
  open: boolean
  onToggle: () => void
}) {
  return (
    <li className="!mt-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-4 text-left text-[14px] font-semibold text-info hover:bg-raised"
      >
        <Copy size={15} aria-hidden="true" />
        {open ? 'Hide' : 'Show'} {count} more that may be the same
      </button>
    </li>
  )
}

export function QueueItem({ row, selected }: { row: QueueRow; selected: boolean }) {
  const risk = peopleAtRisk(row.lifeSafety)
  return (
    <li>
      <Link
        to={`/incidents/${row.id}`}
        aria-current={selected ? 'true' : undefined}
        data-incident-id={row.id}
        className={`flex gap-3 rounded-xl border p-3 ${selected ? 'border-info bg-raised' : 'border-line bg-panel hover:border-quiet'}`}
      >
        <TypeIcon type={row.type} severity={row.severity} partial={row.partial ?? false} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[16px] font-bold">
              {row.unread && (
                <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-info">
                  <span className="sr-only">Not opened yet. </span>
                </span>
              )}
              {typeName(row.type)}
            </span>
            <span className="tnum shrink-0 text-[13px] text-quiet">{row.when}</span>
          </span>
          <span className="block truncate text-[14px] text-soft">
            <DangerWord severity={row.severity} partial={row.partial ?? false} /> · {placeLine(row)}
          </span>
          {risk && <span className="mt-0.5 block text-[14px] font-bold text-alarm">{risk}</span>}
          {row.doubt && (
            <span className="mt-0.5 block">
              <PlaceNotSure />
            </span>
          )}
          {row.problem ? (
            <span className="mt-0.5 flex items-center gap-1.5 text-[14px] font-semibold text-warn">
              <AlertTriangle size={15} className="shrink-0" aria-hidden="true" /> {row.problem}
            </span>
          ) : (
            row.note && <span className="mt-0.5 block text-[14px] text-info">{row.note}</span>
          )}
          {row.says && <span className="mt-0.5 block">{row.says}</span>}
          {row.words && <span className="mt-0.5 block text-[14px]">{row.words}</span>}
          {row.hasCamera && (
            <span className="mt-0.5 flex items-center gap-1.5 text-[14px] font-semibold text-info">
              <Video size={15} className="shrink-0" aria-hidden="true" /> Camera on
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}
