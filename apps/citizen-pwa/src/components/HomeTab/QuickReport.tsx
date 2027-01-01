import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { HeartPulse, LifeBuoy, Phone } from 'lucide-react'
import { hasOwnHotline, type MunicipalityContact } from '../../hooks/useMunicipalityContact.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { HAZARD_TILE_CLASS, HazardTile, REPORT_TYPES } from '../HazardTile.js'

const URGENT = [
  { need: 'trapped', labelKey: 'fast.trapped', Icon: LifeBuoy },
  { need: 'injured', labelKey: 'fast.injured', Icon: HeartPulse },
] as const

function CallLink({
  hotline,
  label,
  shortLabel,
}: {
  hotline: string
  label: string
  shortLabel: string
}) {
  return (
    <a
      href={`tel:${hotline.replace(/[^\d+]/g, '')}`}
      aria-label={label}
      className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-surface-200 px-3 py-1.5 text-center text-[0.9375rem] font-bold leading-tight text-surface-900 no-underline active:bg-surface-100"
    >
      <Phone size={18} aria-hidden="true" className="shrink-0 text-danger-600" />
      {shortLabel}
    </a>
  )
}

function CallRow({
  contact,
  townId,
}: {
  contact: MunicipalityContact
  townId: string | undefined
}) {
  const { t } = useLanguage()
  const hasLocalHotline = hasOwnHotline(contact, townId)
  return (
    <div className={`mt-3 grid gap-3 ${hasLocalHotline ? 'grid-cols-2' : 'grid-cols-1'}`}>
      <CallLink
        hotline="911"
        label={t('fast.call911')}
        shortLabel={hasLocalHotline ? '911' : t('fast.call911')}
      />
      {hasLocalHotline ? (
        <CallLink
          hotline={contact.hotline}
          label={t('home.contacts.callLabel', { label: contact.label })}
          shortLabel={contact.label}
        />
      ) : null}
    </div>
  )
}

export function QuickReport({
  contact,
  townId,
  isEmergency,
  hasCallsAbove,
  children,
}: {
  contact: MunicipalityContact
  townId: string | undefined
  isEmergency: boolean
  /** The same two calls already stand on top of the page. */
  hasCallsAbove: boolean
  /** What is happening now: after the calls for help, before the ordinary reports. */
  children?: ReactNode
}) {
  const { t } = useLanguage()
  return (
    <section aria-labelledby="quick-report-title" className="px-4 pb-7 pt-5 short:pt-2">
      <h2
        id="quick-report-title"
        className={`m-0 font-display text-[1.625rem] font-extrabold leading-none text-surface-900 ${
          // Small phone, big storm: the room goes to the buttons.
          isEmergency ? 'short:text-base short:leading-none' : 'short:text-[1.375rem]'
        }`}
      >
        {t('home.quick.title')}
      </h2>

      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3 short:mt-2">
        {URGENT.map(({ need, labelKey, Icon }) => (
          <Link
            key={need}
            to={`/report?need=${need}`}
            className="chunky flex min-h-16 min-w-0 items-center gap-2 rounded-2xl bg-danger-600 px-3 pb-2.5 pt-1.5 text-base font-bold leading-tight text-white no-underline"
          >
            <Icon size={24} aria-hidden="true" className="shrink-0" />
            {t(labelKey)}
          </Link>
        ))}
      </div>
      {hasCallsAbove ? null : <CallRow contact={contact} townId={townId} />}
      <div className="mt-6 empty:hidden">{children}</div>

      <ul className="m-0 mt-5 grid list-none grid-cols-4 large:grid-cols-2 gap-x-2 gap-y-4 p-0">
        {REPORT_TYPES.map((type) => (
          <li key={type}>
            <Link to={`/report?type=${type}`} className={HAZARD_TILE_CLASS}>
              <HazardTile type={type} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
