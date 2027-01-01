import { Split } from 'lucide-react'
import { separateReport } from '../../data/actions'
import { useJoined } from '../../data/useIncident'
import { useNow } from '../../data/useNow'
import type { Incident } from '../../lib/incidents'
import { ago, count, peopleAtRisk, placeLine, rescueDetails } from '../../lib/words'
import { Button } from '../../ui/ui'
import { useAction } from '../../ui/Notices'
import { CitizenTalk } from './CitizenTalk'
import { PlaceNotSure } from './PlaceNotSure'
import { Reporter } from './Reporter'

function JoinedReport({ report }: { report: Incident }) {
  const now = useNow(60_000)
  const [busy, run] = useAction()
  const { lifeSafety } = report
  const said = [peopleAtRisk(lifeSafety), ...rescueDetails(lifeSafety)].filter(Boolean).join('. ')
  return (
    <li className="rounded-xl border border-line bg-base p-3">
      {report.partial && <p className="font-semibold text-soft">Getting the details…</p>}
      {said && <p className="font-bold text-alarm">{said}</p>}
      <p>{report.description ? `“${report.description}”` : 'The caller wrote nothing more.'}</p>
      <p className="mt-0.5 text-[13px] text-quiet">
        {placeLine({ ...report, landmark: undefined })} · {ago(report.reportedAt, now)}
      </p>
      {report.landmark && <p className="font-semibold">Near: {report.landmark}</p>}
      {report.doubt && <PlaceNotSure />}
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
      <div className="mt-2">
        <CitizenTalk incident={report} />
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
