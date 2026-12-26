import { useLanguage } from '../hooks/useLanguage.js'
import { getHazardTypePresentation } from '../utils/status-registry.js'
import type { MessageKey } from '../utils/translations.js'

// Short names: a tile has room for one or two words.
const TILE_LABELS = {
  flood: 'incident.flood',
  fire: 'incident.fire',
  accident: 'home.quick.accident',
  typhoon: 'incident.typhoon',
  landslide: 'home.quick.landslide',
  structural: 'home.quick.structural',
  public_disturbance: 'home.quick.disturbance',
  other: 'home.quick.other',
} as const satisfies Record<string, MessageKey>

export type ReportType = keyof typeof TILE_LABELS

/** What a citizen can report, in the order both Home and the form show it. */
export const REPORT_TYPES = Object.keys(TILE_LABELS) as ReportType[]

/** For the link or button around a tile. */
export const HAZARD_TILE_CLASS =
  'group flex w-full flex-col items-center gap-2 border-0 bg-transparent p-0 text-center text-sm font-bold leading-tight text-surface-900 no-underline'

export function HazardTile({ type }: { type: ReportType }) {
  const { t } = useLanguage()
  const { icon: Icon, colorToken } = getHazardTypePresentation(type)
  return (
    <>
      <span
        className="chunky flex h-[68px] w-[68px] items-center justify-center rounded-[22px] pb-1 text-white group-active:translate-y-[3px]"
        style={{ backgroundColor: colorToken }}
      >
        <Icon size={34} />
      </span>
      {t(TILE_LABELS[type])}
    </>
  )
}
