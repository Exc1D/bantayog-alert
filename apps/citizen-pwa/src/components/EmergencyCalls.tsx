import { Phone } from 'lucide-react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { hasOwnHotline, useMunicipalityContact } from '../hooks/useMunicipalityContact.js'

/** 911, then the hotline of the town this phone watches, when that town has its own. */
export function EmergencyCalls() {
  const { t } = useLanguage()
  const townId = useHomeTown()
  const contact = useMunicipalityContact(townId)
  return (
    <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-3">
      <a
        href="tel:911"
        className="chunky flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-danger-600 px-2 pb-2.5 pt-1.5 text-center text-[1.0625rem] font-bold leading-tight text-white no-underline"
      >
        <Phone size={20} aria-hidden="true" className="shrink-0" />
        {t('fast.call911')}
      </a>
      {hasOwnHotline(contact, townId) ? (
        <a
          aria-label={t('home.contacts.callLabel', { label: contact.label })}
          href={`tel:${contact.hotline.replace(/[^\d+]/g, '')}`}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-surface-300 bg-white px-2 py-1.5 text-center text-[1.0625rem] font-bold leading-tight text-surface-900 no-underline active:bg-surface-100"
        >
          <Phone size={20} aria-hidden="true" className="shrink-0 text-danger-600" />
          {contact.label}
        </a>
      ) : null}
    </div>
  )
}
