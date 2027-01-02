import { useState } from 'react'
import { toPhone } from '@bantayog/shared-validators'
import { useReportsOf } from '../../data/useReportsOf'
import { useNow } from '../../data/useNow'
import { DONE_STATUSES } from '../../lib/incidents'
import { ago, doneStatus, placeLine, typeName } from '../../lib/words'
import { Button, TypeIcon } from '../../ui/ui'

const SHOWN = 3

/** One incident for one trouble: whoever calls twice must not become two roofs to go to. */
export function ReportedBefore({
  phone,
  onOpen,
}: {
  phone: string
  onOpen: (incidentId: string) => void
}) {
  const now = useNow(60_000)
  const [isLong, setIsLong] = useState(false)
  const { isAsked, reports, hasMore, failing, where } = useReportsOf(toPhone(phone))
  if (!isAsked) return null
  if (!reports) {
    return failing ? (
      <p role="status" className="font-semibold text-warn">
        We could not check if this number has reported before. Trying again…
      </p>
    ) : (
      <p className="text-[14px] text-quiet">Looking if this number has reported before…</p>
    )
  }
  if (reports.length === 0) {
    return <p className="text-[14px] text-quiet">This number has not reported{where} before.</p>
  }
  return (
    <section
      role="status"
      aria-label="This number has reported before"
      className="rounded-xl border border-warn/50 bg-warn/10 px-4 py-3"
    >
      <p className="font-semibold text-warn">This number has reported before. Is it the same?</p>
      <ul className="mt-2 space-y-2">
        {reports
          .slice(0, isLong ? undefined : SHOWN)
          .map(({ id, type, severity, status, reportedAt, ...place }) => (
            <li key={id} className="flex items-center gap-3">
              <TypeIcon type={type} severity={severity} size={34} />
              <p className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {typeName(type)}, {placeLine(place)}
                </span>
                <span className="block text-[14px] text-soft">
                  {ago(reportedAt, now)}
                  {DONE_STATUSES.includes(status) && ` · ${doneStatus(status)}`}
                </span>
                <span className="block truncate text-[14px] text-quiet">{place.description}</span>
              </p>
              <Button
                onClick={() => {
                  onOpen(id)
                }}
              >
                Open it
              </Button>
            </li>
          ))}
      </ul>
      {!isLong && reports.length > SHOWN && (
        <Button
          look="bare"
          className="mt-1 px-0"
          onClick={() => {
            setIsLong(true)
          }}
        >
          And {reports.length - SHOWN} more. Show all
        </Button>
      )}
      {hasMore && (
        <p className="mt-1 text-[14px] text-soft">
          Not all reports of this number are here. There can be more.
        </p>
      )}
    </section>
  )
}
