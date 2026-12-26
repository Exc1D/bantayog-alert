import { Split } from 'lucide-react'
import { separateReport } from '../../data/actions'
import { useJoined } from '../../data/useIncident'
import { useNow } from '../../data/useNow'
import type { Incident } from '../../lib/incidents'
import { ago, count, placeLine } from '../../lib/words'
import { Button } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { Reporter } from './Reporter'

function JoinedReport({ report }: { report: Incident }) {
  const now = useNow(60_000)
  const [busy, run] = useAction()
  return (
    <li className="rounded-xl border border-line bg-base p-3">
      <p>{report.description ? `“${report.description}”` : 'The caller wrote nothing more.'}</p>
      <p className="mt-0.5 text-[13px] text-quiet">
        {placeLine(report)} · {ago(report.reportedAt, now)}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Reporter incidentId={report.id} />
        <Button
          busy={busy}
          onClick={() => {
            void run(
              () => separateReport(report.id),
              'Separated. It is under “Needs checking” again.',
            )
          }}
        >
          <Split size={18} aria-hidden="true" /> Separate
        </Button>
      </div>
    </li>
  )
}

/** The other callers. Each keeps their words and their number, and can be taken out again. */
export function Joined({ incident }: { incident: Incident }) {
  const joined = useJoined(incident)
  if (joined.length === 0) return null
  return (
    <section aria-label="Joined reports">
      <h2 className="mb-2 text-[17px] font-bold">
        {count(joined.length, 'other report')} joined into this one
      </h2>
      <ul className="space-y-2">
        {joined.map((report) => (
          <JoinedReport key={report.id} report={report} />
        ))}
      </ul>
    </section>
  )
}
