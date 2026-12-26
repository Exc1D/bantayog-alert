import { ChevronDown, MapPin } from 'lucide-react'
import { useLanguage } from '../hooks/useLanguage.js'
import { MUNI_LABELS_SORTED } from './SubmitReportForm/location-constants.js'

/**
 * The town pill on Home, Map and Feed. A native select sits on top of it:
 * familiar, and it works with every screen reader.
 */
export function TownSelect({
  townId,
  onChange,
  label,
  allLabel,
  isLarge = false,
  isIcon = false,
  isDisabled = false,
}: {
  /** '' means every town, or none chosen yet. */
  townId: string
  onChange: (townId: string) => void
  label: string
  /** Offers every town at once under this name. */
  allLabel?: string
  isLarge?: boolean
  /** Beside tabs that already name the town. */
  isIcon?: boolean
  isDisabled?: boolean
}) {
  const { t } = useLanguage()
  const emptyLabel = allLabel ?? t('home.town.choose')
  return (
    <label
      className={`relative inline-flex min-w-0 items-center gap-1.5 font-bold text-surface-900 focus-within:ring-4 focus-within:ring-surface-900 ${
        isLarge
          ? 'chunky mt-3 min-h-12 w-full justify-center rounded-2xl bg-[#FFC93C] px-4 text-lg'
          : 'min-h-11 rounded-full bg-white px-3.5 text-base'
      }`}
    >
      <MapPin size={18} aria-hidden="true" className="shrink-0 text-[#D93A22]" />
      <span aria-hidden="true" hidden={isIcon} className="truncate">
        {MUNI_LABELS_SORTED.find(({ id }) => id === townId)?.label ?? emptyLabel}
      </span>
      <ChevronDown size={18} aria-hidden="true" className="shrink-0" />
      <select
        aria-label={label}
        value={townId}
        disabled={isDisabled}
        onChange={(event) => {
          onChange(event.target.value)
        }}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      >
        <option value="" disabled={!allLabel}>
          {emptyLabel}
        </option>
        {MUNI_LABELS_SORTED.map(({ id, label: town }) => (
          <option key={id} value={id}>
            {town}
          </option>
        ))}
      </select>
    </label>
  )
}
