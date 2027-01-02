import { useReportsOf } from '../../data/useReportsOf'
import { useNow } from '../../data/useNow'
import { DONE_STATUSES } from '../../lib/incidents'
import { ago, doneStatus, placeLine, typeName } from '../../lib/words'
import { Button, TypeIcon } from '../../ui/ui'
import { toMobile } from '../people/person'

const SHOWN = 3

/** One incident for one trouble: whoever calls twice must not become two roofs to go to. */
export function ReportedBefore({
  mobile,
  onOpen,
}: {
  mobile: string
  onOpen: (incidentId: string) => void
}) {
  const now = useNow(60_000)
  const { reports = [] } = useReportsOf(toMobile(mobile))
  if (reports.length === 0) return null
  return (
    <section
      role="status"
      aria-label="This number has reported before"
      className="rounded-xl border border-warn/50 bg-warn/10 px-4 py-3"
    >
      <p className="font-semibold text-warn">This number has reported before. Is it the same?</p>
      <ul className="mt-2 space-y-2">
        {reports.slice(0, SHOWN).map(({ id, type, severity, status, reportedAt, ...where }) => (
          <li key={id} className="flex items-center gap-3">
            <TypeIcon type={type} severity={severity} size={34} />
            <p className="min-w-0 flex-1">
              <span className="block font-semibold">
                {typeName(type)}, {placeLine(where)}
              </span>
              <span className="block text-[14px] text-soft">
                {ago(reportedAt, now)}
                {DONE_STATUSES.includes(status) && ` · ${doneStatus(status)}`}
              </span>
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
    </section>
  )
}
