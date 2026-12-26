import { Link } from 'react-router-dom'
import {
  BrickWall,
  Car,
  Flame,
  HeartPulse,
  LifeBuoy,
  MoreHorizontal,
  MountainSnow,
  Phone,
  UsersRound,
  Waves,
  Wind,
} from 'lucide-react'
import type { MunicipalityContact } from '../../hooks/useMunicipalityContact.js'
import { useLanguage } from '../../hooks/useLanguage.js'

// Each links to /report with the type already chosen.
const TYPES = [
  {
    type: 'flood',
    labelKey: 'incident.flood',
    Icon: Waves,
    color: 'bg-[#2476D8] [--edge:#174F94]',
  },
  { type: 'fire', labelKey: 'incident.fire', Icon: Flame, color: 'bg-[#EE5A24] [--edge:#A93A10]' },
  {
    type: 'accident',
    labelKey: 'home.quick.accident',
    Icon: Car,
    color: 'bg-[#C77700] [--edge:#8A5200]',
  },
  {
    type: 'typhoon',
    labelKey: 'incident.typhoon',
    Icon: Wind,
    color: 'bg-[#6A4FD0] [--edge:#463196]',
  },
  {
    type: 'landslide',
    labelKey: 'home.quick.landslide',
    Icon: MountainSnow,
    color: 'bg-[#96612F] [--edge:#64401E]',
  },
  {
    type: 'structural',
    labelKey: 'home.quick.structural',
    Icon: BrickWall,
    color: 'bg-[#50697C] [--edge:#344756]',
  },
  {
    type: 'public_disturbance',
    labelKey: 'home.quick.disturbance',
    Icon: UsersRound,
    color: 'bg-[#C4397F] [--edge:#872357]',
  },
  {
    type: 'other',
    labelKey: 'home.quick.other',
    Icon: MoreHorizontal,
    color: 'bg-[#0D7D73] [--edge:#07534C]',
  },
] as const

const URGENT = [
  { need: 'trapped', labelKey: 'fast.trapped', Icon: LifeBuoy },
  { need: 'injured', labelKey: 'fast.injured', Icon: HeartPulse },
] as const

function CallLink({ hotline, label }: { hotline: string; label: string }) {
  return (
    <a
      href={`tel:${hotline.replace(/[^\d+]/g, '')}`}
      className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-surface-200 px-3 py-1.5 text-center text-[15px] font-bold leading-tight text-surface-900 no-underline active:bg-surface-100"
    >
      <Phone size={18} aria-hidden="true" className="shrink-0 text-danger-600" />
      {label}
    </a>
  )
}

export function QuickReport({ contact }: { contact: MunicipalityContact }) {
  const { t } = useLanguage()
  return (
    <section aria-labelledby="quick-report-title" className="px-4 pb-6 pt-5">
      <h2
        id="quick-report-title"
        className="m-0 font-display text-[28px] font-extrabold leading-none text-surface-900"
      >
        {t('home.quick.title')}
      </h2>
      <p className="mt-1 text-[15px] text-surface-600">{t('home.quick.hint')}</p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {URGENT.map(({ need, labelKey, Icon }) => (
          <Link
            key={need}
            to={`/report?need=${need}`}
            className="chunky flex min-h-16 items-center gap-2.5 rounded-2xl bg-danger-600 px-3.5 py-2 text-base font-bold leading-tight text-white no-underline [--edge:#821010]"
          >
            <Icon size={26} aria-hidden="true" className="shrink-0" />
            {t(labelKey)}
          </Link>
        ))}
      </div>

      <ul className="m-0 mt-5 grid list-none grid-cols-4 gap-x-2 gap-y-4 p-0">
        {TYPES.map(({ type, labelKey, Icon, color }) => (
          <li key={type}>
            <Link
              to={`/report?type=${type}`}
              className="group flex flex-col items-center gap-2 text-center text-sm font-bold leading-tight text-surface-900 no-underline"
            >
              <span
                className={`chunky flex h-[68px] w-[68px] items-center justify-center rounded-[22px] text-white group-active:translate-y-1 group-active:shadow-none ${color}`}
              >
                <Icon size={34} strokeWidth={2.25} aria-hidden="true" />
              </span>
              {t(labelKey)}
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <CallLink hotline="911" label={t('fast.call911')} />
        <CallLink
          hotline={contact.hotline}
          label={t('home.contacts.callLabel', { label: contact.label })}
        />
      </div>
    </section>
  )
}
