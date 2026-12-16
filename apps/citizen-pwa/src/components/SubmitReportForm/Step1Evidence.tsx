import { useLanguage } from '../../hooks/useLanguage.js'
import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  Car,
  Flame,
  HelpCircle,
  Wind,
  Waves,
  BrickWall,
  MountainSnow,
  Megaphone,
  X,
} from 'lucide-react'
import { Button } from '../ui/Button'
import type { RescueDetails } from '../../services/rescue-details.js'
import { WizardHeader } from './WizardHeader'
import { RescueDetailsFields } from './RescueDetailsFields.js'
import type { FastReportPreset } from './useReportWizard.js'
import type { MessageKey } from '../../utils/translations.js'

const MAX_PHOTO_BYTES = 20 * 1024 * 1024 // 20 MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const COMMON_INCIDENT_COUNT = 4

interface Step1EvidenceProps {
  onNext: (data: {
    reportType: string
    description: string
    peopleInjured: boolean
    peopleTrapped: boolean
    urgencyReason?: string
    rescue?: RescueDetails
    photoFile: File | null
  }) => void
  onBack: () => void
  isSubmitting?: boolean
  initialReportType?: string
  initialDescription?: string
  initialPeopleInjured?: boolean
  initialPeopleTrapped?: boolean
  initialUrgencyReason?: string
  initialRescue?: RescueDetails
  /** When set, a "Someone trapped or hurt?" card leads to the one-screen fast report. */
  onStartFastReport?: (preset: FastReportPreset) => void
}

const INCIDENT_TYPES = [
  {
    value: 'flood',
    labelKey: 'incident.flood',
    Icon: Waves,
    colorClass: 'text-info-500',
    selBorder: 'border-info-500',
    selBg: 'bg-info-500/10',
    selText: 'text-info-500',
  },
  {
    value: 'fire',
    labelKey: 'incident.fire',
    Icon: Flame,
    colorClass: 'text-danger-500',
    selBorder: 'border-danger-500',
    selBg: 'bg-danger-500/10',
    selText: 'text-danger-500',
  },
  {
    value: 'accident',
    labelKey: 'incident.accident',
    Icon: Car,
    colorClass: 'text-warning-500',
    selBorder: 'border-warning-500',
    selBg: 'bg-warning-500/10',
    selText: 'text-warning-500',
  },
  {
    value: 'typhoon',
    labelKey: 'incident.typhoon',
    Icon: Wind,
    colorClass: 'text-warning-500',
    selBorder: 'border-warning-500',
    selBg: 'bg-warning-500/10',
    selText: 'text-warning-500',
  },
  {
    value: 'landslide',
    labelKey: 'incident.landslide',
    Icon: MountainSnow,
    colorClass: 'text-surface-600',
    selBorder: 'border-surface-600',
    selBg: 'bg-surface-600/10',
    selText: 'text-surface-600',
  },
  {
    value: 'structural',
    labelKey: 'incident.structural',
    Icon: BrickWall,
    colorClass: 'text-danger-500',
    selBorder: 'border-danger-500',
    selBg: 'bg-danger-500/10',
    selText: 'text-danger-500',
  },
  {
    value: 'public_disturbance',
    labelKey: 'incident.public_disturbance',
    Icon: Megaphone,
    colorClass: 'text-warning-500',
    selBorder: 'border-warning-500',
    selBg: 'bg-warning-500/10',
    selText: 'text-warning-500',
  },
  {
    value: 'other',
    labelKey: 'incident.other',
    Icon: HelpCircle,
    colorClass: 'text-surface-500',
    selBorder: 'border-surface-500',
    selBg: 'bg-surface-500/10',
    selText: 'text-surface-500',
  },
] as const

export function Step1Evidence({
  onNext,
  onBack,
  isSubmitting = false,
  initialReportType = '',
  initialDescription = '',
  initialPeopleInjured = false,
  initialPeopleTrapped = false,
  initialUrgencyReason = '',
  initialRescue = {},
  onStartFastReport,
}: Step1EvidenceProps) {
  const { language, t } = useLanguage()
  // Default to empty so the user must actively pick a type. This is what
  // gates the "Skip photo for now" path — without it, Skip silently
  // submitted whatever the seeded default was.
  const [reportType, setReportType] = useState(initialReportType)
  const [description, setDescription] = useState(initialDescription)
  const [peopleInjured, setPeopleInjured] = useState(initialPeopleInjured)
  const [peopleTrapped, setPeopleTrapped] = useState(initialPeopleTrapped)
  const [urgencyReason, setUrgencyReason] = useState(initialUrgencyReason)
  const [rescue, setRescue] = useState<RescueDetails>(initialRescue)
  const someoneNeedsHelp = peopleInjured || peopleTrapped
  const [showAllIncidentTypes, setShowAllIncidentTypes] = useState(() =>
    INCIDENT_TYPES.slice(COMMON_INCIDENT_COUNT).some(({ value }) => value === initialReportType),
  )
  // Errors are kept as message keys so a language switch re-renders them.
  const [reportTypeError, setReportTypeError] = useState<MessageKey | null>(null)
  const [descriptionError, setDescriptionError] = useState<MessageKey | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoError, setPhotoError] = useState<{ key: MessageKey; sizeMb?: string } | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const canRenderCanvasPreview = typeof createImageBitmap === 'function'

  useEffect(() => {
    if (!photoFile || !canvasRef.current || !canRenderCanvasPreview) {
      return
    }

    let cancelled = false
    let bitmap: ImageBitmap | null = null
    const canvas = canvasRef.current
    const context = canvas.getContext('2d')
    if (!context) {
      return
    }

    void createImageBitmap(photoFile)
      .then((nextBitmap) => {
        if (cancelled) {
          nextBitmap.close()
          return
        }

        bitmap = nextBitmap
        const width = 320
        const height = Math.max(1, Math.round((nextBitmap.height / nextBitmap.width) * width))
        canvas.width = width
        canvas.height = height
        context.clearRect(0, 0, width, height)
        context.drawImage(nextBitmap, 0, 0, width, height)
      })
      .catch(() => {
        context.clearRect(0, 0, canvas.width, canvas.height)
      })

    return () => {
      cancelled = true
      bitmap?.close()
      context.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [canRenderCanvasPreview, photoFile])

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null
    if (!file) {
      setPhotoFile(null)
      setPhotoError(null)
      return
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setPhotoError({ key: 'step1.errorPhotoType' })
      setPhotoFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    if (file.size > MAX_PHOTO_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1)
      setPhotoError({ key: 'step1.errorPhotoSize', sizeMb })
      setPhotoFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }
    setPhotoError(null)
    setPhotoFile(file)
  }

  const handleNext = () => {
    const trimmedDescription = description.trim()
    const trimmedUrgencyReason = urgencyReason.trim()
    if (!reportType) {
      setReportTypeError('step1.errorType')
      return
    }
    if (!trimmedDescription) {
      setDescriptionError('step1.errorDescription')
      return
    }
    setReportTypeError(null)
    setDescriptionError(null)
    onNext({
      reportType,
      description: trimmedDescription,
      peopleInjured,
      peopleTrapped,
      ...(trimmedUrgencyReason ? { urgencyReason: trimmedUrgencyReason } : {}),
      // Answers stay in state if the citizen flips back to "No", but are only
      // sent while someone is actually trapped or injured.
      ...(someoneNeedsHelp && Object.keys(rescue).length > 0 ? { rescue } : {}),
      photoFile,
    })
  }

  return (
    <div lang={language} className="min-h-[100dvh] bg-surface-100 flex flex-col">
      <WizardHeader titleKey="step1.title" step={1} onBack={onBack} />

      {/* Content */}
      <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-6">
        {onStartFastReport && <FastReportEntry onStart={onStartFastReport} />}

        {/* Incident type grid */}
        <div>
          <p className="text-sm font-semibold text-surface-700 mb-3 block">
            {t('step1.typeQuestion')}
          </p>
          <div className="grid grid-cols-2 gap-3">
            {(showAllIncidentTypes
              ? INCIDENT_TYPES
              : INCIDENT_TYPES.slice(0, COMMON_INCIDENT_COUNT)
            ).map(({ value, labelKey, Icon, colorClass, selBorder, selBg, selText }) => {
              const isSelected = reportType === value
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setReportType(value)
                    setReportTypeError(null)
                  }}
                  className={`flex flex-col items-center justify-center gap-2 min-h-[80px] px-3 py-3 rounded-xl border-2 transition-all active:scale-95 ${
                    isSelected
                      ? `${selBorder} ${selBg} shadow-sm`
                      : 'border-surface-200 bg-white hover:border-surface-300'
                  }`}
                >
                  <Icon size={28} className={isSelected ? selText : colorClass} />
                  {/* Hazard hues fail AA as text; the label stays dark. */}
                  <span
                    className={`text-sm ${isSelected ? 'font-semibold text-surface-900' : 'font-medium text-surface-600'}`}
                  >
                    {t(labelKey)}
                  </span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setShowAllIncidentTypes((isShowingAll) => !isShowingAll)
            }}
            className="mt-2 flex min-h-11 w-full items-center justify-center rounded-lg bg-transparent text-sm font-semibold text-brand-600"
          >
            {showAllIncidentTypes ? t('step1.fewerTypes') : t('step1.moreTypes')}
          </button>
          {reportTypeError && (
            <p role="alert" className="mt-2 text-xs text-danger-500 font-medium">
              {t(reportTypeError)}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="report-description"
            className="text-sm font-semibold text-surface-700 mb-2 block"
          >
            {t('step1.description')}
          </label>
          <textarea
            id="report-description"
            value={description}
            aria-invalid={Boolean(descriptionError)}
            aria-describedby={descriptionError ? 'report-description-error' : undefined}
            onChange={(e) => {
              setDescription(e.target.value)
              setDescriptionError(null)
            }}
            placeholder={t('step1.descriptionPlaceholder')}
            className="min-h-28 w-full resize-none rounded-xl border-2 border-surface-200 bg-white px-4 py-3 text-base text-surface-900 placeholder:text-surface-300 focus:border-brand-500 focus:outline-none transition-colors"
            maxLength={500}
          />
          {descriptionError && (
            <p
              id="report-description-error"
              role="alert"
              className="mt-2 text-xs text-danger-500 font-medium"
            >
              {t(descriptionError)}
            </p>
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-surface-200 bg-white p-4">
          <div>
            <p className="text-sm font-semibold text-surface-700 mb-2">{t('step1.injured')}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-label={t('step1.injuredYes')}
                aria-pressed={peopleInjured}
                onClick={() => {
                  setPeopleInjured(true)
                }}
                className={`min-h-11 rounded-xl border-2 text-sm font-semibold transition-all active:scale-[0.98] ${
                  peopleInjured
                    ? 'border-danger-500 bg-danger-500 text-white'
                    : 'border-surface-200 bg-white text-surface-700'
                }`}
              >
                {t('common.yes')}
              </button>
              <button
                type="button"
                aria-label={t('step1.injuredNo')}
                aria-pressed={!peopleInjured}
                onClick={() => {
                  setPeopleInjured(false)
                }}
                className={`min-h-11 rounded-xl border-2 text-sm font-semibold transition-all active:scale-[0.98] ${
                  !peopleInjured
                    ? 'border-brand-500 bg-brand-500 text-white'
                    : 'border-surface-200 bg-white text-surface-700'
                }`}
              >
                {t('common.no')}
              </button>
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-surface-700 mb-2">{t('step1.trapped')}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-label={t('step1.trappedYes')}
                aria-pressed={peopleTrapped}
                onClick={() => {
                  setPeopleTrapped(true)
                }}
                className={`min-h-11 rounded-xl border-2 text-sm font-semibold transition-all active:scale-[0.98] ${
                  peopleTrapped
                    ? 'border-danger-500 bg-danger-500 text-white'
                    : 'border-surface-200 bg-white text-surface-700'
                }`}
              >
                {t('common.yes')}
              </button>
              <button
                type="button"
                aria-label={t('step1.trappedNo')}
                aria-pressed={!peopleTrapped}
                onClick={() => {
                  setPeopleTrapped(false)
                }}
                className={`min-h-11 rounded-xl border-2 text-sm font-semibold transition-all active:scale-[0.98] ${
                  !peopleTrapped
                    ? 'border-brand-500 bg-brand-500 text-white'
                    : 'border-surface-200 bg-white text-surface-700'
                }`}
              >
                {t('common.no')}
              </button>
            </div>
          </div>

          {someoneNeedsHelp && <RescueDetailsFields value={rescue} onChange={setRescue} />}

          <div>
            <label
              htmlFor="urgency-reason"
              className="text-sm font-semibold text-surface-700 mb-2 block"
            >
              {t('step1.urgency')}
              <span className="font-normal text-surface-400 ml-1">{t('common.optional')}</span>
            </label>
            <textarea
              id="urgency-reason"
              value={urgencyReason}
              onChange={(e) => {
                setUrgencyReason(e.target.value)
              }}
              placeholder={t('step1.urgencyPlaceholder')}
              className="min-h-20 w-full resize-none rounded-xl border-2 border-surface-200 bg-surface-50 px-4 py-3 text-base text-surface-900 placeholder:text-surface-300 focus:border-brand-500 focus:bg-white focus:outline-none transition-colors"
              maxLength={500}
            />
          </div>
        </div>

        {/* Photo capture */}
        <div>
          <label
            htmlFor="photo-input"
            className="text-sm font-semibold text-surface-700 mb-2 block"
          >
            {t('step1.photo')}
            <span className="font-normal text-surface-400 ml-1">{t('common.optional')}</span>
          </label>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePhotoChange}
            aria-label={t('step1.uploadPhoto')}
            className="hidden"
            id="photo-input"
            ref={fileInputRef}
          />
          {!photoFile ? (
            <button
              type="button"
              onClick={() => document.getElementById('photo-input')?.click()}
              className="w-full h-40 rounded-xl border-2 border-dashed border-surface-300 flex flex-col items-center justify-center gap-2 active:bg-surface-50 transition-colors bg-white"
            >
              <Camera size={32} className="text-surface-400" />
              <span className="text-sm text-surface-400">{t('step1.tapPhoto')}</span>
              {language === 'en' && (
                <span className="text-xs text-surface-300">Larawan ng insidente</span>
              )}
            </button>
          ) : (
            <div className="relative w-full h-40 rounded-xl overflow-hidden border border-surface-200 bg-white">
              {canRenderCanvasPreview ? (
                <canvas
                  ref={canvasRef}
                  aria-label={t('step1.photoPreview')}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center">
                  <p className="text-sm text-surface-600">{photoFile.name}</p>
                  <p className="text-xs text-surface-400">{t('step1.photoChosen')}</p>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setPhotoFile(null)
                  setPhotoError(null)
                  if (fileInputRef.current) {
                    fileInputRef.current.value = ''
                  }
                }}
                className="absolute top-2 right-2 w-11 h-11 rounded-full bg-surface-900/60 flex items-center justify-center active:bg-surface-900/80 transition-colors"
                aria-label={t('step1.removePhoto')}
              >
                <X size={16} className="text-white" />
              </button>
            </div>
          )}
          {photoError && (
            <p role="alert" className="mt-2 text-xs text-danger-500 font-medium">
              {t(photoError.key, photoError.sizeMb ? { size: photoError.sizeMb } : undefined)}
            </p>
          )}
          {!photoFile && (
            <button
              type="button"
              onClick={handleNext}
              className="w-full text-center text-sm text-brand-500 font-medium mt-2 bg-transparent border-none cursor-pointer min-h-[44px] flex items-center justify-center"
            >
              {t('step1.skipPhoto')}
            </button>
          )}
        </div>
      </div>

      {/* Bottom action */}
      <div className="sticky bottom-0 z-float bg-surface-100/90 border-t border-surface-200 px-5 py-4">
        <Button
          variant="primary"
          fullWidth
          onClick={handleNext}
          disabled={!reportType || !description.trim() || isSubmitting}
        >
          {isSubmitting ? t('common.pleaseWait') : t('common.continue')}
        </Button>
      </div>
    </div>
  )
}

// First thing on the report screen: a person in danger should not have to
// pick a hazard, write a description and attach a photo before help is asked.
function FastReportEntry({ onStart }: { onStart: (preset: FastReportPreset) => void }) {
  const { language, t } = useLanguage()
  return (
    <section
      lang={language}
      aria-labelledby="fast-report-entry-title"
      className="rounded-xl border-2 border-danger-500 bg-danger-500/10 p-4 space-y-3"
    >
      <h2 id="fast-report-entry-title" className="m-0 text-base font-bold text-surface-900">
        {t('fast.entryTitle')}
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            onStart('trapped')
          }}
          className="min-h-12 rounded-xl bg-danger-500 px-3 text-sm font-bold text-white active:scale-[0.98]"
        >
          {t('fast.trapped')}
        </button>
        <button
          type="button"
          onClick={() => {
            onStart('injured')
          }}
          className="min-h-12 rounded-xl bg-danger-500 px-3 text-sm font-bold text-white active:scale-[0.98]"
        >
          {t('fast.injured')}
        </button>
      </div>
      <p className="m-0 text-xs text-surface-700">{t('fast.entryHint')}</p>
    </section>
  )
}
