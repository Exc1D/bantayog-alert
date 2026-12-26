import { Link } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import type { PublicIncident } from '../MapTab/types.js'

/** As many as fit between the landmark and Bantay. The bubble says when there are more. */
const MAX_PINS = 2

/** What is going on, planted in the picture of the town. Each sign opens its report on the map. */
export function LivePins({ incidents, place }: { incidents: PublicIncident[]; place: string }) {
  const { t } = useLanguage()
  const byType = new Map<string, PublicIncident[]>()
  for (const incident of incidents) {
    byType.set(incident.reportType, [...(byType.get(incident.reportType) ?? []), incident])
  }
  return (
    <>
      <ul
        aria-label={t('home.scene.pins')}
        className="m-0 flex shrink-0 list-none self-end p-0 pb-9"
      >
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
                className="relative flex w-11 flex-col items-center pt-2 no-underline active:translate-y-0.5"
              >
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-xl border-2 border-solid border-white text-white"
                  style={{ backgroundColor: hazard.colorToken }}
                >
                  <hazard.icon size={20} />
                </span>
                <span aria-hidden="true" className="h-4 w-1 rounded-b bg-white" />
                {group.length > 1 ? (
                  <span className="absolute -right-0.5 top-0 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-solid border-white bg-surface-900 px-1 text-xs font-bold text-white">
                    {group.length}
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="absolute bottom-2 left-4 m-0 rounded-full bg-surface-900/80 px-2.5 py-1 text-xs font-semibold leading-none text-white">
        {t('home.scene.notMap')}
      </p>
    </>
  )
}
