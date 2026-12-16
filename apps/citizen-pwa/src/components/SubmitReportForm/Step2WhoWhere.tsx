import { useState, useEffect } from 'react'
import { MapPin, Navigation } from 'lucide-react'
import { WizardHeader } from './WizardHeader'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'
import { Button } from '../ui/Button'
import { isQuotaExceededError, isSecurityError } from '../../utils/storage-errors'
import { useGpsLocation } from '../../hooks/useGpsLocation'
import { useMunicipalityBarangays } from '../../hooks/useMunicipalityBarangays'
import { getAutoLocationEnabled } from '../../lib/userSettings'
import { MunicipalitySelector } from './MunicipalitySelector'
import { BarangaySelector } from './BarangaySelector'
import { ContactFields } from './ContactFields'
import {
  validateStep2WhoWhere,
  type LocationConfidence,
  type Step2WhoWhereNextData,
} from './step2-policy'

interface Step2WhoWhereProps {
  onNext: (data: Step2WhoWhereNextData) => void
  onBack: () => void
  isSubmitting?: boolean
  initialValues?: {
    location?: { lat: number; lng: number }
    reporterName?: string
    reporterMsisdn?: string
    locationMethod?: 'gps' | 'manual'
    locationConfidence?: LocationConfidence
    municipalityId?: string
    barangayId?: string
    nearestLandmark?: string
  }
}

export function Step2WhoWhere({
  onNext,
  onBack,
  isSubmitting = false,
  initialValues,
}: Step2WhoWhereProps) {
  const { language, t } = useLanguage()
  const {
    location,
    locationMethod,
    isLoading: gpsLoading,
    locationError,
    attemptGps,
    resetGps,
    setLocationMethod,
  } = useGpsLocation(getAutoLocationEnabled())

  const {
    selectedMunicipalityId,
    selectedBarangayId,
    handleSelectMunicipality,
    handleSelectBarangay,
  } = useMunicipalityBarangays()

  const [nearestLandmark, setNearestLandmark] = useState<string>(
    initialValues?.nearestLandmark ?? '',
  )
  const [reporterName, setReporterName] = useState(initialValues?.reporterName ?? '')
  const [reporterMsisdn, setReporterMsisdn] = useState(initialValues?.reporterMsisdn ?? '')
  const [locationConfidence, setLocationConfidence] = useState<LocationConfidence>(
    initialValues?.locationConfidence ?? 'manual',
  )
  const [nameError, setNameError] = useState<MessageKey | null>(null)
  const [phoneError, setPhoneError] = useState<MessageKey | null>(null)
  const [hasMemory, setHasMemory] = useState(false)
  const [municipalityError, setMunicipalityError] = useState<MessageKey | null>(null)

  // Name, phone and confidence are restored by the useState initializers above.
  // locationMethod lives in useGpsLocation, which has no initial-value param.
  // Municipality / barangay hooks expose no setters, so the user re-selects them.
  useEffect(() => {
    if (initialValues?.locationMethod) setLocationMethod(initialValues.locationMethod)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* eslint-disable react-hooks/set-state-in-effect -- restoring session storage for name/phone */
  useEffect(() => {
    try {
      const savedName = sessionStorage.getItem('bantayog.reporter.name')
      const savedMsisdn = sessionStorage.getItem('bantayog.reporter.msisdn')
      if (savedName || savedMsisdn) {
        if (savedName && !initialValues?.reporterName) {
          setReporterName(savedName)
        }
        if (savedMsisdn && !initialValues?.reporterMsisdn) {
          setReporterMsisdn(savedMsisdn)
        }
        setHasMemory(true)
      }
    } catch (err: unknown) {
      if (isQuotaExceededError(err)) {
        console.warn('[Step2WhoWhere] Storage quota exceeded, skipping pre-fill')
      } else if (!isSecurityError(err)) {
        console.warn('[Step2WhoWhere] Unexpected storage read error, skipping pre-fill', err)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect */

  // Normalize locationConfidence when switching to manual — exact doesn't
  // make sense for municipality-only entries and would silently downgrade
  // to the same-follow-up logic.
  /* eslint-disable react-hooks/set-state-in-effect -- normalizing state derived from locationMethod is the canonical use for setState-in-effect */
  useEffect(() => {
    if (locationMethod === 'manual' && locationConfidence === 'exact') {
      setLocationConfidence('manual')
    }
  }, [locationMethod, locationConfidence])
  /* eslint-enable react-hooks/set-state-in-effect */

  const locationConfidenceOptions = [
    { value: 'exact' as const, label: t('confidence.exact'), detail: t('confidence.exactDetail') },
    {
      value: 'approximate' as const,
      label: t('confidence.approximate'),
      detail: t('confidence.approximateDetail'),
    },
    {
      value: 'manual' as const,
      label: t('confidence.manual'),
      detail: t('confidence.manualDetail'),
    },
  ]

  const handleNext = () => {
    setNameError(null)
    setPhoneError(null)
    setMunicipalityError(null)

    const policy = validateStep2WhoWhere({
      location,
      locationMethod,
      selectedMunicipalityId,
      selectedBarangayId,
      nearestLandmark,
      reporterName,
      reporterMsisdn,
      locationConfidence,
    })
    if (policy.status === 'error') {
      setMunicipalityError(policy.errors.municipality ?? null)
      setNameError(policy.errors.reporterName ?? null)
      setPhoneError(policy.errors.reporterMsisdn ?? null)
      return
    }

    try {
      sessionStorage.setItem('bantayog.reporter.name', reporterName)
      sessionStorage.setItem('bantayog.reporter.msisdn', reporterMsisdn)
    } catch (err: unknown) {
      if (isQuotaExceededError(err)) {
        console.warn('[Step2WhoWhere] Storage quota exceeded, skipping persist')
      } else if (!isSecurityError(err)) {
        console.warn('[Step2WhoWhere] Unexpected storage write error, skipping persist', err)
      }
    }

    onNext(policy.next)
  }

  const canProceed =
    (locationMethod === 'gps' && !!location) ||
    (locationMethod === 'manual' && !!selectedMunicipalityId)

  return (
    <div lang={language} className="min-h-[100dvh] bg-surface-100 flex flex-col">
      <WizardHeader titleKey="step2.title" step={2} onBack={onBack} />

      {/* Content */}
      <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-6">
        {/* Location */}
        <div className="space-y-3">
          <p className="text-sm font-semibold text-surface-700 block">{t('step2.location')}</p>

          {locationMethod === null && !gpsLoading ? (
            <div className="space-y-2">
              <button
                type="button"
                className="w-full flex items-center gap-3 px-4 py-3.5 bg-white border border-surface-200 rounded-xl cursor-pointer text-sm font-semibold text-surface-900 active:bg-surface-50 transition-colors text-left"
                onClick={() => {
                  setLocationConfidence('exact')
                  void attemptGps()
                }}
              >
                <div className="w-8 h-8 rounded-full bg-brand-100 flex items-center justify-center">
                  <Navigation size={16} className="text-brand-500" />
                </div>
                {t('step2.useGps')}
              </button>
              <button
                type="button"
                className="w-full flex items-center gap-3 px-4 py-3.5 bg-white border border-surface-200 rounded-xl cursor-pointer text-sm font-semibold text-surface-900 active:bg-surface-50 transition-colors text-left"
                onClick={() => {
                  setLocationMethod('manual')
                  setLocationConfidence('manual')
                }}
              >
                <div className="w-8 h-8 rounded-full bg-surface-100 flex items-center justify-center">
                  <MapPin size={16} className="text-surface-600" />
                </div>
                {t('step2.pickManual')}
              </button>
            </div>
          ) : null}

          {gpsLoading ? (
            <div className="flex flex-col items-center gap-3 py-8 bg-white rounded-xl border border-surface-200">
              <div className="w-6 h-6 border-2 border-surface-200 border-t-brand-500 rounded-full animate-spin" />
              <p className="text-sm text-surface-600">{t('step2.gettingLocation')}</p>
            </div>
          ) : null}

          {locationMethod === 'gps' && !gpsLoading && !location ? (
            <div className="space-y-2">
              {locationError && <p className="text-xs text-danger-500">{t(locationError)}</p>}
              <button
                type="button"
                className="w-full flex items-center gap-3 px-4 py-3.5 bg-white border border-surface-200 rounded-xl cursor-pointer text-sm font-semibold text-surface-900 active:bg-surface-50 transition-colors text-left"
                onClick={() => {
                  resetGps()
                  setLocationMethod('manual')
                  setLocationConfidence('manual')
                }}
              >
                <div className="w-8 h-8 rounded-full bg-surface-100 flex items-center justify-center">
                  <MapPin size={16} className="text-surface-600" />
                </div>
                {t('step2.switchManual')}
              </button>
            </div>
          ) : null}

          {locationMethod === 'gps' && location ? (
            <div className="bg-white rounded-xl border border-surface-200 p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-8 h-8 rounded-full bg-brand-100 flex items-center justify-center">
                  <Navigation size={16} className="text-brand-500" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-surface-900">
                    {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
                  </p>
                  <p className="text-xs text-surface-400">{t('step2.gpsAccuracy')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetGps()
                  }}
                  className="min-h-11 px-2 text-xs font-semibold text-brand-500 bg-transparent border-none cursor-pointer"
                >
                  {t('common.change')}
                </button>
              </div>
              {locationError && <p className="text-xs text-danger-500">{t(locationError)}</p>}
              <div className="bg-surface-100 rounded-lg h-14 relative">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 bg-warning-500 border-2 border-white rounded-full" />
              </div>
            </div>
          ) : null}

          {locationMethod === 'manual' ? (
            <div className="space-y-3">
              <MunicipalitySelector
                value={selectedMunicipalityId}
                onChange={(muniId) => {
                  setMunicipalityError(null)
                  handleSelectMunicipality(muniId)
                }}
                error={municipalityError ? t(municipalityError) : null}
              />
              <BarangaySelector
                municipalityId={selectedMunicipalityId}
                value={selectedBarangayId ?? ''}
                onChange={handleSelectBarangay}
              />
            </div>
          ) : null}

          {locationMethod === 'manual' && selectedMunicipalityId ? (
            <div>
              <label
                htmlFor="report-landmark"
                className="text-sm font-semibold text-surface-700 block mb-2"
              >
                {t('area.landmark')}
                <span className="font-normal text-surface-400 ml-1">{t('common.optional')}</span>
              </label>
              <input
                id="report-landmark"
                name="landmark"
                type="text"
                value={nearestLandmark}
                onChange={(e) => {
                  setNearestLandmark(e.target.value)
                }}
                placeholder={t('step2.landmarkPlaceholder')}
                className="w-full min-h-[56px] rounded-xl border-2 border-surface-200 bg-white px-4 text-base text-surface-900 placeholder:text-surface-300 focus:border-brand-500 focus:outline-none transition-colors"
                maxLength={200}
              />
            </div>
          ) : null}

          {locationMethod !== null ? (
            <div className="rounded-xl border border-surface-200 bg-white p-4">
              <p className="text-sm font-semibold text-surface-700 mb-3">
                {t('step2.confidence')}
              </p>
              <div className="grid gap-2">
                {locationConfidenceOptions
                  .filter((o) => !(locationMethod === 'manual' && o.value === 'exact'))
                  .map((option) => {
                    const isSelected = locationConfidence === option.value
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setLocationConfidence(option.value)
                        }}
                        className={`min-h-14 rounded-xl border-2 px-3 py-2 text-left transition-all active:scale-[0.99] ${
                          isSelected
                            ? 'border-brand-500 bg-brand-50 text-surface-900'
                            : 'border-surface-200 bg-white text-surface-700'
                        }`}
                      >
                        <span className="block text-sm font-semibold">{option.label}</span>
                        <span className="block text-xs text-surface-500">{option.detail}</span>
                      </button>
                    )
                  })}
              </div>
            </div>
          ) : null}
        </div>

        {/* Contact */}
        {locationMethod !== null && (
          <ContactFields
            reporterName={reporterName}
            onReporterNameChange={setReporterName}
            nameError={nameError ? t(nameError) : null}
            onNameErrorClear={() => {
              setNameError(null)
            }}
            reporterMsisdn={reporterMsisdn}
            onReporterMsisdnChange={setReporterMsisdn}
            phoneError={phoneError ? t(phoneError) : null}
            onPhoneErrorClear={() => {
              setPhoneError(null)
            }}
            hasMemory={hasMemory}
          />
        )}
      </div>

      {/* Bottom action — always rendered so users always see what to do next.
          Before a location method is picked, show a polite hint instead of
          hiding the entire region (which previously felt like silent failure). */}
      <div className="sticky bottom-0 z-float bg-surface-100/90 border-t border-surface-200 px-5 py-4">
        {locationMethod === null ? (
          <p role="status" className="text-center text-sm font-medium text-surface-700">
            {t('step2.pickMethodHint')}
          </p>
        ) : (
          <Button
            variant="primary"
            fullWidth
            onClick={handleNext}
            disabled={!canProceed || isSubmitting}
          >
            {isSubmitting ? t('common.pleaseWait') : t('step2.review')}
          </Button>
        )}
      </div>
    </div>
  )
}
