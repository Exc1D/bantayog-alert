import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowLeft, MapPin, Navigation, Phone } from 'lucide-react'
import { Button } from '../ui/Button'
import { useGpsLocation } from '../../hooks/useGpsLocation'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useMunicipalityBarangays } from '../../hooks/useMunicipalityBarangays'
import { getAutoLocationEnabled } from '../../lib/userSettings'
import { isQuotaExceededError, isSecurityError } from '../../utils/storage-errors'
import type { RescueDetails } from '../../services/rescue-details.js'
import { MunicipalitySelector } from './MunicipalitySelector'
import { BarangaySelector } from './BarangaySelector'
import { RescueDetailsFields } from './RescueDetailsFields.js'
import { buildFastReport, type FastLocation, type FastReportResult } from './fast-report.js'
import type { FastReportPreset, Step1Data, Step2Data } from './useReportWizard.js'

// Same key Step 2 writes, so a returning reporter never retypes their number.
const SAVED_MSISDN_KEY = 'bantayog.reporter.msisdn'

const HAZARDS = [
  { value: 'flood', labelKey: 'hazard.flood' },
  { value: 'fire', labelKey: 'hazard.fire' },
  { value: 'landslide', labelKey: 'hazard.landslide' },
  { value: 'accident', labelKey: 'hazard.accident' },
  { value: 'structural', labelKey: 'hazard.structural' },
  { value: 'typhoon', labelKey: 'hazard.typhoon' },
] as const

interface FastReportProps {
  preset: FastReportPreset
  onBack: () => void
  onSubmit: (step1: Step1Data, step2: Step2Data) => void
  isSubmitting?: boolean
  error?: string | null
}

type FieldError = Extract<FastReportResult, { status: 'error' }>

const toggle = (selected: boolean) =>
  `min-h-12 rounded-xl border-2 px-3 text-sm font-semibold transition-all active:scale-[0.98] ${
    selected
      ? 'border-danger-500 bg-danger-500 text-white'
      : 'border-surface-200 bg-white text-surface-700'
  }`

function readSavedMsisdn(): string {
  try {
    return sessionStorage.getItem(SAVED_MSISDN_KEY) ?? ''
  } catch (err: unknown) {
    if (!isQuotaExceededError(err) && !isSecurityError(err)) {
      console.warn('[FastReport] Could not read saved number', err)
    }
    return ''
  }
}

function saveMsisdn(value: string) {
  try {
    sessionStorage.setItem(SAVED_MSISDN_KEY, value)
  } catch (err: unknown) {
    if (!isQuotaExceededError(err) && !isSecurityError(err)) {
      console.warn('[FastReport] Could not save number', err)
    }
  }
}

type Gps = ReturnType<typeof useGpsLocation>
type Area = ReturnType<typeof useMunicipalityBarangays>

function toFastLocation(gps: Gps, area: Area, landmark: string): FastLocation | null {
  // Still finding a fix: the earlier choice is the one being replaced.
  if (gps.isLoading) return null
  if (gps.locationMethod === 'gps' && gps.location) {
    return { method: 'gps', location: gps.location }
  }
  if (gps.locationMethod !== 'manual') return null
  return {
    method: 'manual',
    municipalityId: area.selectedMunicipalityId,
    ...(area.selectedBarangayId ? { barangay: area.selectedBarangayId } : {}),
    ...(landmark ? { landmark } : {}),
  }
}

// The fields send() focuses when an answer is missing. Created by the screen
// and passed in, so the form state below holds plain values only.
interface FastReportRefs {
  who: RefObject<HTMLButtonElement | null>
  location: RefObject<HTMLDivElement | null>
  phone: RefObject<HTMLInputElement | null>
}

// Everything the fast report remembers between taps, and the one way out:
// send(), which validates, focuses the first missing answer, or submits once.
function useFastReportForm(
  preset: FastReportPreset,
  onSubmit: FastReportProps['onSubmit'],
  error: string | null,
  refs: FastReportRefs,
) {
  const [trapped, setTrapped] = useState(preset === 'trapped')
  const [injured, setInjured] = useState(preset === 'injured')
  const [rescue, setRescue] = useState<RescueDetails>({})
  const [reportType, setReportType] = useState<string>('')
  const [phone, setPhone] = useState(readSavedMsisdn)
  const [notes, setNotes] = useState('')
  const [consent, setConsent] = useState(false)
  const [fieldError, setFieldError] = useState<FieldError | null>(null)
  const [landmark, setLandmark] = useState('')

  const gps = useGpsLocation(getAutoLocationEnabled())
  const area = useMunicipalityBarangays()

  // A double tap lands before the disabled button re-renders; two drafts would
  // be two reports in the queue. Re-armed only when saving fails.
  const sentRef = useRef(false)

  useEffect(() => {
    if (error) sentRef.current = false
  }, [error])

  useEffect(() => {
    if (!fieldError) return
    refs[fieldError.field].current?.focus()
  }, [fieldError, refs])

  const send = () => {
    if (sentRef.current) return
    const result = buildFastReport({
      trapped,
      injured,
      rescue,
      notes,
      location: toFastLocation(gps, area, landmark),
      phone,
      ...(reportType ? { reportType } : {}),
    })
    if (result.status === 'error') {
      setFieldError(result)
      return
    }
    setFieldError(null)
    saveMsisdn(phone)
    sentRef.current = true
    onSubmit(result.step1, result.step2)
  }

  const clearError = (field: FieldError['field']) => {
    if (fieldError?.field === field) setFieldError(null)
  }

  return {
    trapped,
    toggleTrapped: () => {
      setTrapped((v) => !v)
      clearError('who')
    },
    injured,
    toggleInjured: () => {
      setInjured((v) => !v)
      clearError('who')
    },
    rescue,
    setRescue,
    reportType,
    toggleReportType: (value: string) => {
      setReportType((current) => (current === value ? '' : value))
    },
    phone,
    setPhone: (value: string) => {
      setPhone(value)
      clearError('phone')
    },
    notes,
    setNotes,
    consent,
    setConsent,
    landmark,
    setLandmark,
    fieldError,
    gps,
    area,
    send,
  }
}

/**
 * One screen for "someone is trapped or hurt right now". With location on and
 * a remembered number it is consent + send. Calling 911 stays an equal first
 * action: Bantayog is a report to MDRRMO staff, not a guaranteed rescue.
 */
export function FastReport({
  preset,
  onBack,
  onSubmit,
  isSubmitting = false,
  error = null,
}: FastReportProps) {
  const whoRef = useRef<HTMLButtonElement | null>(null)
  const locationRef = useRef<HTMLDivElement | null>(null)
  const phoneRef = useRef<HTMLInputElement | null>(null)
  const refs = useMemo(() => ({ who: whoRef, location: locationRef, phone: phoneRef }), [])
  const form = useFastReportForm(preset, onSubmit, error, refs)
  const { language, t } = useLanguage()

  return (
    <div lang={language} className="min-h-[100dvh] bg-white flex flex-col">
      <div className="sticky top-0 z-nav bg-white border-b border-surface-200 px-4 py-3 flex items-center gap-3">
        {/* Leaving mid-save would drop the answers and hide a failed save. */}
        <button
          type="button"
          onClick={onBack}
          disabled={isSubmitting}
          aria-label={t('common.back')}
          className="w-11 h-11 flex items-center justify-center rounded-full active:bg-surface-200 transition-colors disabled:opacity-40"
        >
          <ArrowLeft size={24} className="text-surface-700" />
        </button>
        <h1 className="flex-1 font-display text-xl font-extrabold leading-tight text-surface-900">
          {t('fast.title')}
        </h1>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-6">
        <CallFor911 />
        <WhoNeedsHelp form={form} firstButtonRef={whoRef} />
        <RescueDetailsFields
          value={form.rescue}
          onChange={form.setRescue}
          locationHintKey="fast.locationHint"
        />
        <HazardPicker selected={form.reportType} onToggle={form.toggleReportType} />

        <div ref={locationRef} tabIndex={-1} className="space-y-3 outline-none">
          <p className="text-sm font-semibold text-surface-700 m-0">{t('fast.where')}</p>
          <FastLocationPicker
            gps={form.gps}
            area={form.area}
            landmark={form.landmark}
            onLandmark={form.setLandmark}
          />
        </div>

        <div>
          <label htmlFor="fast-phone" className="text-sm font-semibold text-surface-700 block mb-2">
            {t('fast.phone')}{' '}
            <span className="font-normal text-surface-500">{t('fast.phoneHint')}</span>
          </label>
          <input
            ref={phoneRef}
            id="fast-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={form.phone}
            aria-invalid={form.fieldError?.field === 'phone'}
            onChange={(e) => {
              form.setPhone(e.target.value)
            }}
            placeholder="0917 123 4567"
            className="w-full min-h-[56px] rounded-xl border-2 border-surface-200 bg-white px-4 text-base text-surface-900 placeholder:text-surface-300 focus:border-brand-500 focus:outline-none"
            maxLength={20}
          />
        </div>

        <div>
          <label htmlFor="fast-notes" className="text-sm font-semibold text-surface-700 block mb-2">
            {t('fast.notes')}{' '}
            <span className="font-normal text-surface-500">{t('common.optional')}</span>
          </label>
          <textarea
            id="fast-notes"
            value={form.notes}
            onChange={(e) => {
              form.setNotes(e.target.value)
            }}
            placeholder={t('fast.notesPlaceholder')}
            className="min-h-20 w-full resize-none rounded-xl border-2 border-surface-200 bg-white px-4 py-3 text-base text-surface-900 placeholder:text-surface-300 focus:border-brand-500 focus:outline-none"
            maxLength={500}
          />
        </div>
      </div>

      <SendBar
        message={form.fieldError ? t(form.fieldError.messageKey) : error}
        consent={form.consent}
        onConsent={form.setConsent}
        onSend={form.send}
        isSubmitting={isSubmitting}
      />
    </div>
  )
}

function CallFor911() {
  const { t } = useLanguage()
  return (
    <section
      aria-label={t('fast.callAria')}
      className="rounded-xl border-2 border-danger-500 bg-danger-500/10 p-4 space-y-3"
    >
      <p className="m-0 text-sm text-surface-800 leading-relaxed">
        <strong>{t('fast.callLead')}</strong> {t('fast.callBody')}
      </p>
      <a
        href="tel:911"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-danger-500 text-base font-bold text-white no-underline active:scale-[0.98]"
      >
        <Phone size={20} aria-hidden="true" />
        {t('fast.call911')}
      </a>
    </section>
  )
}

function WhoNeedsHelp({
  form,
  firstButtonRef,
}: {
  form: ReturnType<typeof useFastReportForm>
  firstButtonRef: RefObject<HTMLButtonElement | null>
}) {
  const { t } = useLanguage()
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-surface-700">{t('fast.who')}</legend>
      <div className="grid grid-cols-2 gap-2">
        <button
          ref={firstButtonRef}
          type="button"
          aria-pressed={form.trapped}
          className={toggle(form.trapped)}
          onClick={form.toggleTrapped}
        >
          {t('fast.trapped')}
        </button>
        <button
          type="button"
          aria-pressed={form.injured}
          className={toggle(form.injured)}
          onClick={form.toggleInjured}
        >
          {t('fast.injured')}
        </button>
      </div>
    </fieldset>
  )
}

function HazardPicker({
  selected,
  onToggle,
}: {
  selected: string
  onToggle: (value: string) => void
}) {
  const { t } = useLanguage()
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-surface-700">
        {t('fast.cause')}{' '}
        <span className="font-normal text-surface-500">{t('common.optionalSkip')}</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {HAZARDS.map(({ value, labelKey }) => (
          <button
            key={value}
            type="button"
            aria-pressed={selected === value}
            className={toggle(selected === value)}
            onClick={() => {
              onToggle(value)
            }}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function SendBar({
  message,
  consent,
  onConsent,
  onSend,
  isSubmitting,
}: {
  message: string | null
  consent: boolean
  onConsent: (value: boolean) => void
  onSend: () => void
  isSubmitting: boolean
}) {
  const { language, t } = useLanguage()
  return (
    <div className="sticky bottom-0 z-float bg-white border-t border-surface-200 px-5 py-4 space-y-3">
      {message && (
        <p role="alert" className="m-0 text-sm font-semibold text-danger-600">
          {message}
        </p>
      )}
      <label htmlFor="fast-consent" className="flex items-start gap-3 cursor-pointer">
        <input
          id="fast-consent"
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            onConsent(e.currentTarget.checked)
          }}
          className="mt-0.5 w-5 h-5 shrink-0 accent-brand-500"
        />
        <span className="text-sm text-surface-700 leading-relaxed">
          {t('fast.consent')}
          {/* The English line keeps its Filipino affirmation; in Filipino it is the line. */}
          {language === 'en' && (
            <>
              {' '}
              <em className="text-surface-500">Totoo ang ulat na ito.</em>
            </>
          )}
        </span>
      </label>
      <Button variant="red" fullWidth onClick={onSend} disabled={!consent || isSubmitting}>
        {isSubmitting ? t('common.sending') : t('fast.send')}
      </Button>
    </div>
  )
}

function FastLocationPicker({
  gps,
  area,
  landmark,
  onLandmark,
}: {
  gps: Gps
  area: Area
  landmark: string
  onLandmark: (value: string) => void
}) {
  const { t } = useLanguage()
  const pickManually = () => {
    gps.resetGps()
    gps.setLocationMethod('manual')
  }

  if (gps.isLoading) {
    return (
      <div className="rounded-xl border border-surface-200 bg-white p-4 space-y-2">
        <p role="status" className="m-0 text-sm text-surface-600">
          {t('fast.findingLocation')}
        </p>
        <button
          type="button"
          onClick={pickManually}
          className="min-h-11 text-sm font-semibold text-brand-600"
        >
          {t('fast.pickInstead')}
        </button>
      </div>
    )
  }

  if (gps.locationMethod === 'gps' && gps.location) {
    return (
      <div className="rounded-xl border border-surface-200 bg-white p-4 flex items-center gap-3">
        <Navigation size={18} className="text-brand-500 shrink-0" aria-hidden="true" />
        <p className="m-0 flex-1 text-sm font-semibold text-surface-900">
          {t('fast.usingCurrent')}
        </p>
        <button
          type="button"
          onClick={pickManually}
          className="min-h-11 px-2 text-sm font-semibold text-brand-600"
        >
          {t('common.change')}
        </button>
      </div>
    )
  }

  if (gps.locationMethod === 'manual') {
    return (
      <div className="rounded-xl border border-surface-200 bg-white p-4 space-y-3">
        {gps.locationError && <p className="m-0 text-xs text-danger-500">{t(gps.locationError)}</p>}
        <MunicipalitySelector
          value={area.selectedMunicipalityId}
          onChange={area.handleSelectMunicipality}
        />
        <BarangaySelector
          municipalityId={area.selectedMunicipalityId}
          value={area.selectedBarangayId ?? ''}
          onChange={area.handleSelectBarangay}
        />
        <div>
          <label htmlFor="fast-landmark" className="field-label">
            {t('area.landmark')}{' '}
            <span className="field-label-optional">{t('common.optional')}</span>
          </label>
          <input
            id="fast-landmark"
            type="text"
            value={landmark}
            onChange={(e) => {
              onLandmark(e.target.value)
            }}
            placeholder={t('fast.landmarkPlaceholder')}
            className="w-full min-h-12 rounded-xl border-2 border-surface-200 bg-white px-4 text-base"
            maxLength={200}
          />
        </div>
        <button
          type="button"
          onClick={() => void gps.attemptGps()}
          className="min-h-11 text-sm font-semibold text-brand-600"
        >
          {t('fast.useCurrentInstead')}
        </button>
      </div>
    )
  }

  return (
    <div className="grid gap-2">
      <button
        type="button"
        onClick={() => void gps.attemptGps()}
        className="flex min-h-12 items-center gap-3 rounded-xl border border-surface-200 bg-white px-4 text-left text-sm font-semibold text-surface-900"
      >
        <Navigation size={16} className="text-brand-500" aria-hidden="true" />
        {t('fast.useCurrent')}
      </button>
      <button
        type="button"
        onClick={pickManually}
        className="flex min-h-12 items-center gap-3 rounded-xl border border-surface-200 bg-white px-4 text-left text-sm font-semibold text-surface-900"
      >
        <MapPin size={16} className="text-surface-600" aria-hidden="true" />
        {t('fast.pickMunicipality')}
      </button>
    </div>
  )
}
