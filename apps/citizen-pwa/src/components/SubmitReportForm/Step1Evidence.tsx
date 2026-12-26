import { useLanguage } from '../../hooks/useLanguage.js'
import { useEffect, useRef, useState } from 'react'
import { Camera, X } from 'lucide-react'
import { Button } from '../ui/Button'
import type { RescueDetails } from '../../services/rescue-details.js'
import { WizardHeader } from './WizardHeader'
import { RescueDetailsFields } from './RescueDetailsFields.js'
import type { FastReportPreset } from './useReportWizard.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import type { MessageKey } from '../../utils/translations.js'
import { HAZARD_TILE_CLASS, HazardTile, REPORT_TYPES, type ReportType } from '../HazardTile.js'

const MAX_PHOTO_BYTES = 20 * 1024 * 1024 // 20 MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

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
  // Arriving from Home with a type already tapped, nobody is asked again.
  const [isChoosingType, setIsChoosingType] = useState(!initialReportType)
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
    <div lang={language} className="min-h-[100dvh] bg-white flex flex-col">
      <WizardHeader titleKey="step1.title" step={1} onBack={onBack} />

      {/* Content */}
      <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-6">
        {isChoosingType && onStartFastReport ? (
          <FastReportEntry onStart={onStartFastReport} />
        ) : null}

        <div>
          {isChoosingType ? (
            <IncidentTypePicker
              onPick={(type) => {
                setReportType(type)
                setReportTypeError(null)
                setIsChoosingType(false)
              }}
            />
          ) : (
            <ChosenType
              type={reportType}
              onChange={() => {
                setIsChoosingType(true)
              }}
            />
          )}
          {reportTypeError && (
            <p role="alert" className="mt-2 text-sm text-danger-500 font-medium">
              {t(reportTypeError)}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="report-description"
            className="mb-2 block font-display text-[22px] font-extrabold leading-tight text-surface-900"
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
          <YesNoQuestion
            question={t('step1.injured')}
            yesLabel={t('step1.injuredYes')}
            noLabel={t('step1.injuredNo')}
            value={peopleInjured}
            onChange={setPeopleInjured}
          />
          <YesNoQuestion
            question={t('step1.trapped')}
            yesLabel={t('step1.trappedYes')}
            noLabel={t('step1.trappedNo')}
            value={peopleTrapped}
            onChange={setPeopleTrapped}
          />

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
      <div className="sticky bottom-0 z-float border-t border-surface-200 bg-white px-5 py-3">
        {reportType && !description.trim() ? (
          <p className="m-0 mb-2 text-center text-sm font-semibold text-surface-600">
            {t('step1.writeFirst')}
          </p>
        ) : null}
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

function IncidentTypePicker({ onPick }: { onPick: (type: ReportType) => void }) {
  const { t } = useLanguage()
  return (
    <>
      <h2 className="m-0 mb-4 font-display text-[22px] font-extrabold leading-tight text-surface-900">
        {t('step1.typeQuestion')}
      </h2>
      <ul className="m-0 grid list-none grid-cols-4 gap-x-2 gap-y-4 p-0">
        {REPORT_TYPES.map((type) => (
          <li key={type}>
            <button
              type="button"
              className={HAZARD_TILE_CLASS}
              onClick={() => {
                onPick(type)
              }}
            >
              <HazardTile type={type} />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

function ChosenType({ type, onChange }: { type: string; onChange: () => void }) {
  const { t } = useLanguage()
  const { icon: Icon, colorToken, labelKey } = getHazardTypePresentation(type)
  return (
    <div
      className="flex min-h-14 items-center gap-3 rounded-2xl py-1.5 pl-4 pr-1.5 text-white"
      style={{ backgroundColor: colorToken }}
    >
      <Icon size={30} className="shrink-0" />
      <p
        role="status"
        className="m-0 min-w-0 flex-1 font-display text-xl font-extrabold leading-tight"
      >
        <span className="sr-only">{t('step1.typeChosen', { type: t(labelKey) })}</span>
        <span aria-hidden="true">{t(labelKey)}</span>
      </p>
      <button
        type="button"
        onClick={onChange}
        className="min-h-11 rounded-xl border-0 bg-white px-4 text-sm font-bold text-surface-900"
      >
        {t('step1.changeType')}
      </button>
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
      className="rounded-3xl bg-[#FFE9E3] p-4 space-y-3"
    >
      <h2
        id="fast-report-entry-title"
        className="m-0 font-display text-xl font-extrabold leading-tight text-surface-900"
      >
        {t('fast.entryTitle')}
      </h2>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            onStart('trapped')
          }}
          className="chunky min-h-14 rounded-2xl border-0 bg-danger-600 px-3 pb-2 pt-1 text-base font-bold leading-tight text-white"
        >
          {t('fast.trapped')}
        </button>
        <button
          type="button"
          onClick={() => {
            onStart('injured')
          }}
          className="chunky min-h-14 rounded-2xl border-0 bg-danger-600 px-3 pb-2 pt-1 text-base font-bold leading-tight text-white"
        >
          {t('fast.injured')}
        </button>
      </div>
      <p className="m-0 text-xs text-surface-700">{t('fast.entryHint')}</p>
    </section>
  )
}

// "Yes" is red because a yes means someone needs rescue; the aria labels name
// the question so a screen reader user hears which "Yes" they are on.
function YesNoQuestion({
  question,
  yesLabel,
  noLabel,
  value,
  onChange,
}: {
  question: string
  yesLabel: string
  noLabel: string
  value: boolean
  onChange: (value: boolean) => void
}) {
  const { t } = useLanguage()
  const base =
    'min-h-11 rounded-xl border-2 text-sm font-semibold transition-all active:scale-[0.98]'
  const idle = 'border-surface-200 bg-white text-surface-700'
  return (
    <div>
      <p className="text-sm font-semibold text-surface-700 mb-2">{question}</p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-label={yesLabel}
          aria-pressed={value}
          onClick={() => {
            onChange(true)
          }}
          className={`${base} ${value ? 'border-danger-500 bg-danger-500 text-white' : idle}`}
        >
          {t('common.yes')}
        </button>
        <button
          type="button"
          aria-label={noLabel}
          aria-pressed={!value}
          onClick={() => {
            onChange(false)
          }}
          className={`${base} ${!value ? 'border-brand-500 bg-brand-500 text-white' : idle}`}
        >
          {t('common.no')}
        </button>
      </div>
    </div>
  )
}
