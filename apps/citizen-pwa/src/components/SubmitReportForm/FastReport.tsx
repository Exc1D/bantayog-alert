import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, MapPin, Navigation, Phone } from 'lucide-react'
import { Button } from '../ui/Button'
import { useGpsLocation } from '../../hooks/useGpsLocation'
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
  { value: 'flood', label: 'Flood' },
  { value: 'fire', label: 'Fire' },
  { value: 'landslide', label: 'Landslide' },
  { value: 'accident', label: 'Accident' },
  { value: 'structural', label: 'Collapse' },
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

  const whoRef = useRef<HTMLButtonElement | null>(null)
  const locationRef = useRef<HTMLDivElement | null>(null)
  const phoneRef = useRef<HTMLInputElement | null>(null)
  // A double tap lands before the disabled button re-renders; two drafts would
  // be two reports in the queue. Re-armed only when saving fails.
  const sentRef = useRef(false)

  useEffect(() => {
    if (error) sentRef.current = false
  }, [error])

  useEffect(() => {
    if (!fieldError) return
    const target = { who: whoRef, location: locationRef, phone: phoneRef }[fieldError.field]
    target.current?.focus()
  }, [fieldError])

  const location: FastLocation | null =
    gps.locationMethod === 'gps' && gps.location
      ? { method: 'gps', location: gps.location }
      : gps.locationMethod === 'manual'
        ? {
            method: 'manual',
            municipalityId: area.selectedMunicipalityId,
            ...(area.selectedBarangayId ? { barangay: area.selectedBarangayId } : {}),
            ...(landmark ? { landmark } : {}),
          }
        : null

  const handleSend = () => {
    if (sentRef.current) return
    const result = buildFastReport({
      trapped,
      injured,
      rescue,
      notes,
      location,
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

  return (
    <div className="min-h-[100dvh] bg-surface-100 flex flex-col">
      <div className="sticky top-0 z-nav bg-surface-100/90 border-b border-surface-200 px-4 py-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className="w-11 h-11 flex items-center justify-center rounded-full active:bg-surface-200 transition-colors"
        >
          <ArrowLeft size={24} className="text-surface-700" />
        </button>
        <h1 className="text-lg font-semibold text-surface-900 flex-1">Fast report</h1>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-6">
        <section
          aria-label="Call for help"
          className="rounded-xl border-2 border-danger-500 bg-danger-500/10 p-4 space-y-3"
        >
          <p className="m-0 text-sm text-surface-800 leading-relaxed">
            <strong>Life in danger right now? Call 911 too.</strong> This report goes to MDRRMO
            staff. It is not a guaranteed rescue.
          </p>
          <a
            href="tel:911"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-danger-500 text-base font-bold text-white no-underline active:scale-[0.98]"
          >
            <Phone size={20} aria-hidden="true" />
            Call 911
          </a>
        </section>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-surface-700">
            Trapped, hurt, or both?
          </legend>
          <div className="grid grid-cols-2 gap-2">
            <button
              ref={whoRef}
              type="button"
              aria-pressed={trapped}
              className={toggle(trapped)}
              onClick={() => {
                setTrapped((v) => !v)
                clearError('who')
              }}
            >
              Someone is trapped
            </button>
            <button
              type="button"
              aria-pressed={injured}
              className={toggle(injured)}
              onClick={() => {
                setInjured((v) => !v)
                clearError('who')
              }}
            >
              Someone is hurt
            </button>
          </div>
        </fieldset>

        <RescueDetailsFields
          value={rescue}
          onChange={setRescue}
          locationHint="Below, set the location where they are, not where you are."
        />

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-surface-700">
            What caused it?{' '}
            <span className="font-normal text-surface-400">(optional, skip if unsure)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {HAZARDS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={reportType === value}
                className={toggle(reportType === value)}
                onClick={() => {
                  setReportType((current) => (current === value ? '' : value))
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <div ref={locationRef} tabIndex={-1} className="space-y-3 outline-none">
          <p className="text-sm font-semibold text-surface-700 m-0">Where are they?</p>
          <FastLocationPicker gps={gps} area={area} landmark={landmark} onLandmark={setLandmark} />
        </div>

        <div>
          <label htmlFor="fast-phone" className="text-sm font-semibold text-surface-700 block mb-2">
            Your mobile number{' '}
            <span className="font-normal text-surface-400">(rescuers will call you)</span>
          </label>
          <input
            ref={phoneRef}
            id="fast-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            aria-invalid={fieldError?.field === 'phone'}
            onChange={(e) => {
              setPhone(e.target.value)
              clearError('phone')
            }}
            placeholder="0917 123 4567"
            className="w-full min-h-[56px] rounded-xl border-2 border-surface-200 bg-white px-4 text-base text-surface-900 placeholder:text-surface-300 focus:border-brand-500 focus:outline-none"
            maxLength={20}
          />
        </div>

        <div>
          <label htmlFor="fast-notes" className="text-sm font-semibold text-surface-700 block mb-2">
            Anything rescuers should know?{' '}
            <span className="font-normal text-surface-400">(optional)</span>
          </label>
          <textarea
            id="fast-notes"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value)
            }}
            placeholder="Example: water is rising, an old man cannot walk"
            className="min-h-20 w-full resize-none rounded-xl border-2 border-surface-200 bg-white px-4 py-3 text-base text-surface-900 placeholder:text-surface-300 focus:border-brand-500 focus:outline-none"
            maxLength={500}
          />
        </div>
      </div>

      <div className="sticky bottom-0 z-float bg-surface-100 border-t border-surface-200 px-5 py-4 space-y-3">
        {(fieldError ?? error) && (
          <p role="alert" className="m-0 text-sm font-semibold text-danger-600">
            {fieldError?.message ?? error}
          </p>
        )}
        <label htmlFor="fast-consent" className="flex items-start gap-3 cursor-pointer">
          <input
            id="fast-consent"
            type="checkbox"
            checked={consent}
            onChange={(e) => {
              setConsent(e.currentTarget.checked)
            }}
            className="mt-0.5 w-5 h-5 shrink-0 accent-brand-500"
          />
          <span className="text-sm text-surface-700 leading-relaxed">
            This is a real emergency. I consent to sharing this report and my number with MDRRMO and
            responders. <em className="text-surface-500">Totoo ang ulat na ito.</em>
          </span>
        </label>
        <Button variant="red" fullWidth onClick={handleSend} disabled={!consent || isSubmitting}>
          {isSubmitting ? 'Sending...' : 'Send to MDRRMO'}
        </Button>
      </div>
    </div>
  )
}

function FastLocationPicker({
  gps,
  area,
  landmark,
  onLandmark,
}: {
  gps: ReturnType<typeof useGpsLocation>
  area: ReturnType<typeof useMunicipalityBarangays>
  landmark: string
  onLandmark: (value: string) => void
}) {
  const pickManually = () => {
    gps.resetGps()
    gps.setLocationMethod('manual')
  }

  if (gps.isLoading) {
    return (
      <div className="rounded-xl border border-surface-200 bg-white p-4 space-y-2">
        <p role="status" className="m-0 text-sm text-surface-600">
          Finding your location...
        </p>
        <button
          type="button"
          onClick={pickManually}
          className="min-h-11 text-sm font-semibold text-brand-600"
        >
          Pick the municipality instead
        </button>
      </div>
    )
  }

  if (gps.locationMethod === 'gps' && gps.location) {
    return (
      <div className="rounded-xl border border-surface-200 bg-white p-4 flex items-center gap-3">
        <Navigation size={18} className="text-brand-500 shrink-0" aria-hidden="true" />
        <p className="m-0 flex-1 text-sm font-semibold text-surface-900">
          Using your current location
        </p>
        <button
          type="button"
          onClick={pickManually}
          className="min-h-11 px-2 text-sm font-semibold text-brand-600"
        >
          Change
        </button>
      </div>
    )
  }

  if (gps.locationMethod === 'manual') {
    return (
      <div className="rounded-xl border border-surface-200 bg-white p-4 space-y-3">
        {gps.locationError && <p className="m-0 text-xs text-danger-500">{gps.locationError}</p>}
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
            Nearest landmark <span className="field-label-optional">(optional)</span>
          </label>
          <input
            id="fast-landmark"
            type="text"
            value={landmark}
            onChange={(e) => {
              onLandmark(e.target.value)
            }}
            placeholder="e.g. beside the chapel"
            className="w-full min-h-12 rounded-xl border-2 border-surface-200 bg-white px-4 text-base"
            maxLength={200}
          />
        </div>
        <button
          type="button"
          onClick={() => void gps.attemptGps()}
          className="min-h-11 text-sm font-semibold text-brand-600"
        >
          Use my current location instead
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
        Use my current location
      </button>
      <button
        type="button"
        onClick={pickManually}
        className="flex min-h-12 items-center gap-3 rounded-xl border border-surface-200 bg-white px-4 text-left text-sm font-semibold text-surface-900"
      >
        <MapPin size={16} className="text-surface-600" aria-hidden="true" />
        Pick the municipality
      </button>
    </div>
  )
}
