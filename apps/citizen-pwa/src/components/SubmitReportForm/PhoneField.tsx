import type { Ref } from 'react'
import { normalizeMsisdn } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { isQuotaExceededError, isSecurityError } from '../../utils/storage-errors.js'
import { FIELD_CLASS } from '../field-class.js'
import { QUESTION_CLASS } from './ReportHeader.js'

// For this visit only, so the next person on a shared phone does not see it.
const SAVED_MSISDN_KEY = 'bantayog.reporter.msisdn'

export function readSavedPhone(): string {
  try {
    return sessionStorage.getItem(SAVED_MSISDN_KEY) ?? ''
  } catch (err: unknown) {
    if (!isSecurityError(err)) console.warn('[PhoneField] could not read the saved number', err)
    return ''
  }
}

export function savePhone(phone: string): void {
  try {
    sessionStorage.setItem(SAVED_MSISDN_KEY, phone)
  } catch (err: unknown) {
    if (!isQuotaExceededError(err) && !isSecurityError(err)) {
      console.warn('[PhoneField] could not save the number', err)
    }
  }
}

/** The number as the server wants it (+63…), or null when nobody could call it. */
export function toCallablePhone(raw: string): string | null {
  try {
    return normalizeMsisdn(raw)
  } catch {
    return null
  }
}

export function PhoneField({
  value,
  onChange,
  inputRef,
  hasError = false,
}: {
  value: string
  onChange: (value: string) => void
  inputRef?: Ref<HTMLInputElement>
  hasError?: boolean
}) {
  const { t } = useLanguage()
  return (
    <div>
      <label htmlFor="reporter-msisdn" className={`block ${QUESTION_CLASS}`}>
        {t('contact.phone')}
      </label>
      <input
        ref={inputRef}
        id="reporter-msisdn"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={value}
        aria-invalid={hasError}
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
