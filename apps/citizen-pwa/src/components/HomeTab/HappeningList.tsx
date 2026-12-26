import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronRight } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { relativeTimeKey } from '../../lib/time-ago.js'
import { getHazardTypePresentation, getSeverityPresentation } from '../../utils/status-registry.js'
import type { PublicIncident } from '../MapTab/types.js'
import { isActiveIncident } from './town-status.js'

const MAX_ROWS = 5

function IncidentRow({ incident, now }: { incident: PublicIncident; now: number }) {
  const { t } = useLanguage()
  const hazard = getHazardTypePresentation(incident.reportType)
  const severity = getSeverityPresentation(incident.severity)
  const ago = relativeTimeKey(incident.submittedAt, now)
  const isActive = isActiveIncident(incident)
  return (
    <li>
      <Link
        to={`/map?municipality=${encodeURIComponent(incident.municipalityLabel)}`}
        className="flex min-h-16 items-center gap-3 py-2 text-surface-900 no-underline"
      >
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
          style={{ backgroundColor: isActive ? hazard.colorToken : 'var(--surface-500)' }}
        >
          <hazard.icon size={24} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold leading-tight">{t(hazard.labelKey)}</span>
          <span className="block text-sm leading-tight text-surface-600">
            {t(ago.key, { count: ago.count })}
          </span>
        </span>
        {isActive ? (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold"
            style={{ backgroundColor: severity.bg, color: severity.fg }}
          >
            <severity.icon size={14} />
            {t(severity.labelKey)}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-sm font-bold text-[#047857]">
            <CheckCircle2 size={16} aria-hidden="true" />
            {t('home.list.done')}
          </span>
        )}
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-surface-500" />
      </Link>
    </li>
  )
}

/** This week in the town: what is still going on first, then what was dealt with. */
export function HappeningList({
  incidents,
  now,
  place,
}: {
  incidents: PublicIncident[]
  now: number
  place: string
}) {
  const { t } = useLanguage()
  const rows = [...incidents]
    .sort(
      (a, b) =>
        Number(isActiveIncident(b)) - Number(isActiveIncident(a)) || b.submittedAt - a.submittedAt,
    )
    .slice(0, MAX_ROWS)
  if (rows.length === 0) return null
  return (
    <section aria-labelledby="happening-title">
      <h2
        id="happening-title"
        className="m-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900"
      >
        {t('home.list.title', { place })}
      </h2>
      <ul className="m-0 mt-1 list-none divide-y divide-surface-200 p-0">
        {rows.map((incident) => (
          <IncidentRow key={incident.id} incident={incident} now={now} />
        ))}
      </ul>
    </section>
  )
}
