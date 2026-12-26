import { useLanguage } from '../hooks/useLanguage.js'
import type { StatusIcon } from '../utils/status-registry.js'

/** What was picked, on its own colour, with one tap to pick something else. */
export function ChosenRow({
  icon: Icon,
  color,
  label,
  announcement = label,
  onChange,
}: {
  icon: StatusIcon
  color: string
  label: string
  /** What a screen reader says instead of the bare name. */
  announcement?: string
  onChange: () => void
}) {
  const { t } = useLanguage()
  return (
    <div
      className="flex min-h-14 items-center gap-3 rounded-2xl py-1.5 pl-4 pr-1.5 text-white"
      style={{ backgroundColor: color }}
    >
      <Icon size={30} className="shrink-0" />
      <p
        role="status"
        className="m-0 min-w-0 flex-1 font-display text-xl font-extrabold leading-tight"
      >
        <span className="sr-only">{announcement}</span>
        <span aria-hidden="true">{label}</span>
      </p>
      <button
        type="button"
        onClick={onChange}
        className="min-h-11 rounded-xl border-0 bg-white px-4 text-sm font-bold text-surface-900"
      >
        {t('common.change')}
      </button>
    </div>
  )
}
