import { Link } from 'react-router-dom'
import { ChevronRight, Siren } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'

/** A red or amber sky always says why, and leads to the alert. A storm next door is news here too. */
export function AlertRow({ title, place }: { title: string; place?: string | undefined }) {
  const { t } = useLanguage()
  return (
    <Link
      to="/alerts"
      className="flex min-h-[52px] items-center gap-2.5 bg-[#FFE9E3] px-3 py-2 leading-tight text-surface-900 no-underline"
    >
      <Siren size={22} aria-hidden="true" className="shrink-0 text-danger-600" />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.8125rem] font-bold text-danger-600">
          {place ? t('home.now.alertIn', { place }) : t('home.now.alertNearby')}
        </span>
        <span className="block text-[0.9375rem] font-bold">{title}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" className="shrink-0" />
    </Link>
  )
}
