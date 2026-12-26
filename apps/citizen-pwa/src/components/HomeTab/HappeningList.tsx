import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronRight } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { compactTimeKey } from '../../lib/time-ago.js'
import { getHazardTypePresentation, getSeverityPresentation } from '../../utils/status-registry.js'
import { placeName } from '../../utils/place-name.js'
import type { PublicIncident } from '../MapTab/types.js'
import { isActiveIncident } from './town-status.js'

const MAX_ROWS = 5
/** Ahead of the report buttons: the news, but not a wall of it. */
const MAX_NOW = 3

const TITLE_CLASS = 'm-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900'

function IncidentRow({ incident, now }: { incident: PublicIncident; now: number }) {
  const { t } = useLanguage()
  const hazard = getHazardTypePresentation(incident.reportType)
  const severity = getSeverityPresentation(incident.severity)
  const ago = compactTimeKey(incident.submittedAt, now)
  const isActive = isActiveIncident(incident)
  return (
    <li>
      <Link
        to={`/map?municipality=${encodeURIComponent(incident.municipalityLabel)}&pin=${encodeURIComponent(incident.id)}`}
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
          <span className="block text-sm leading-snug text-surface-700">
            {placeName(incident)}, {t(ago.key, { count: ago.count })}
          </span>
          {isActive ? (
            <span
              className="mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold leading-none"
              style={{ backgroundColor: severity.bg, color: severity.fg }}
            >
              <severity.icon size={14} />
              {t(severity.labelKey)}
            </span>
          ) : null}
        </span>
        {isActive ? null : (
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

/** What the list shows first: what is still going on, then the newest. */
export function byNews(a: PublicIncident, b: PublicIncident): number {
  return Number(isActiveIncident(b)) - Number(isActiveIncident(a)) || b.submittedAt - a.submittedAt
}

function IncidentRows({ incidents, now }: { incidents: PublicIncident[]; now: number }) {
  return (
    <ul className="m-0 mt-1 list-none divide-y divide-surface-200 p-0">
      {incidents.map((incident) => (
        <IncidentRow key={incident.id} incident={incident} now={now} />
      ))}
    </ul>
  )
}

interface ListProps {
  incidents: PublicIncident[]
  now: number
  place: string
  /** Every row, for the list on the Map tab. Home shows only the first few. */
  isWhole?: boolean
}

/** What is going on right now, straight after the calls for help. */
export function HappeningNow({ incidents, now, place, isWhole = false }: ListProps) {
  const { t } = useLanguage()
  const active = incidents.filter(isActiveIncident).sort(byNews)
  if (active.length === 0) return null
  return (
    <section aria-labelledby="happening-now-title">
      <h2 id="happening-now-title" className={TITLE_CLASS}>
        {t('home.list.now', { place })}
      </h2>
      <IncidentRows incidents={active.slice(0, isWhole ? undefined : MAX_NOW)} now={now} />
      {active.length > MAX_NOW && !isWhole ? (
        <Link
          to={`/map?municipality=${encodeURIComponent(place)}`}
          className="btn btn--secondary btn--full mt-2 no-underline"
        >
          {t('home.list.more', { count: active.length })}
        </Link>
      ) : null}
    </section>
  )
}

/** What was dealt with this week: proof that reporting works. */
export function DoneThisWeek({ incidents, now, place, isWhole = false }: ListProps) {
  const { t } = useLanguage()
  const rows = incidents
    .filter((incident) => !isActiveIncident(incident))
    .sort(byNews)
    .slice(0, isWhole ? undefined : MAX_ROWS)
  if (rows.length === 0) return null
  return (
    <section aria-labelledby="happening-title">
      <h2 id="happening-title" className={TITLE_CLASS}>
        {t('home.list.title', { place })}
      </h2>
      <IncidentRows incidents={rows} now={now} />
    </section>
  )
}
