import { useState } from 'react'
import { normalizeMsisdn } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { readVisit, saveVisit } from '../../lib/visit-store.js'
import type { MessageKey } from '../../utils/translations.js'
import { FIELD_CLASS } from '../field-class.js'
import { QUESTION_CLASS } from './ReportHeader.js'

const SAVED_MSISDN_KEY = 'bantayog.reporter.msisdn'

/** The number, kept for this visit as it is typed. */
export function usePhone(initial?: string): [string, (phone: string) => void] {
  const [phone, setPhone] = useState(() => initial ?? readVisit(SAVED_MSISDN_KEY) ?? '')
  return [
    phone,
    (next) => {
      setPhone(next)
      saveVisit(SAVED_MSISDN_KEY, next)
    },
  ]
}

/** The number as the server wants it (+63…), or null when nobody could call it. */
export function toCallablePhone(raw: string): string | null {
  try {
    return normalizeMsisdn(raw)
  } catch {
    return null
  }
}

export function whatPhoneNeeds(phone: string): MessageKey | null {
  if (!phone.trim()) return 'contact.missingPhone'
  return toCallablePhone(phone) ? null : 'contact.badPhone'
}

export function PhoneField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useLanguage()
  return (
    <div id="ask-phone">
      <label htmlFor="reporter-msisdn" className={`block ${QUESTION_CLASS}`}>
        {t('contact.phone')}
      </label>
      <input
        id="reporter-msisdn"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={value}
        aria-describedby="reporter-msisdn-hint"
        onChange={(event) => {
          onChange(event.target.value)
        }}
        placeholder="0917 123 4567"
        maxLength={20}
        className={`${FIELD_CLASS} mt-3 text-lg tracking-wide`}
      />
      <p id="reporter-msisdn-hint" className="m-0 mt-2 text-sm leading-snug text-surface-700">
        {t('contact.phoneWhy')}
      </p>
    </div>
  )
}
