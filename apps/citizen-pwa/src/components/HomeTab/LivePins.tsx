import { Link } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import type { PublicIncident } from '../MapTab/types.js'

/** As many as fit beside Bantay on a small phone. */
const MAX_PINS = 3

/** What is going on, planted in the picture of the town. Each sign opens its report on the map. */
export function LivePins({ incidents, place }: { incidents: PublicIncident[]; place: string }) {
  const { t } = useLanguage()
  const byType = new Map<string, PublicIncident[]>()
  for (const incident of incidents) {
    byType.set(incident.reportType, [...(byType.get(incident.reportType) ?? []), incident])
  }
  return (
    <div className="mr-auto min-w-0 self-end pb-3 pl-4">
      <ul aria-label={t('home.scene.pins')} className="m-0 flex list-none gap-1.5 p-0">
        {[...byType].slice(0, MAX_PINS).map(([type, group]) => {
          const hazard = getHazardTypePresentation(type)
          return (
            <li key={type}>
              <Link
                to={`/map?municipality=${encodeURIComponent(place)}&pin=${encodeURIComponent(group[0]?.id ?? '')}`}
                aria-label={t('home.scene.pin', {
                  hazard: t(hazard.labelKey),
                  count: group.length,
                })}
                className="relative flex flex-col items-center no-underline active:translate-y-0.5"
              >
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-2xl border-[3px] border-solid border-white text-white"
                  style={{ backgroundColor: hazard.colorToken }}
                >
                  <hazard.icon size={24} />
                </span>
                <span aria-hidden="true" className="h-4 w-1.5 rounded-b bg-white" />
                {group.length > 1 ? (
                  <span className="absolute -right-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-solid border-white bg-surface-900 px-1 text-xs font-bold text-white">
                    {group.length}
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="m-0 mt-1 inline-block rounded-full bg-surface-900/80 px-2.5 py-1 text-xs font-semibold leading-none text-white">
        {t('home.scene.notMap')}
      </p>
    </div>
  )
}
