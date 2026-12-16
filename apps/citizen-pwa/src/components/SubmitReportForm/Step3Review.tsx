import { useState, useRef, type ComponentType } from 'react'
import {
  Heart,
  Car,
  Flame,
  HelpCircle,
  Wind,
  Waves,
  BrickWall,
  MountainSnow,
  Megaphone,
  AlertTriangle,
  MapPin,
  AlertCircle,
  Image,
  User,
  Pencil,
} from 'lucide-react'
import { Button } from '../ui/Button'
import type { RescueDetails } from '../../services/rescue-details.js'
import { buildReportReadiness } from './report-readiness.js'
import { WizardHeader } from './WizardHeader'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

interface Step3ReviewProps {
  onBack: () => void
  onSubmit: () => void
  reportData: {
    reportType: string
    description: string
    peopleInjured: boolean
    peopleTrapped: boolean
    locationConfidence: 'exact' | 'approximate' | 'manual'
    urgencyReason?: string
    rescue?: RescueDetails
    location: { lat: number; lng: number }
    reporterName: string
    reporterMsisdn: string
    locationMethod: 'gps' | 'manual'
    photoAttached: boolean
    municipalityLabel?: string
    barangayId?: string
    nearestLandmark?: string
  }
  isSubmitting?: boolean
}

type ReportData = Step3ReviewProps['reportData']
type IncidentType = (typeof INCIDENT_TYPES)[number]
type IconComponent = ComponentType<{ size?: number; className?: string }>

const INCIDENT_TYPES = [
  { value: 'flood', labelKey: 'incident.flood', Icon: Waves },
  { value: 'fire', labelKey: 'incident.fire', Icon: Flame },
  { value: 'accident', labelKey: 'incident.accident', Icon: Car },
  { value: 'typhoon', labelKey: 'incident.typhoon', Icon: Wind },
  { value: 'landslide', labelKey: 'incident.landslide', Icon: MountainSnow },
  { value: 'structural', labelKey: 'incident.structural', Icon: BrickWall },
  { value: 'public_disturbance', labelKey: 'incident.public_disturbance', Icon: Megaphone },
  { value: 'other', labelKey: 'incident.other', Icon: HelpCircle },
] as const

function SubmissionContextBanner() {
  const { t } = useLanguage()
  return (
    <div className="bg-brand-50 rounded-xl border border-brand-200 p-4 relative overflow-hidden">
      <div className="flex gap-3 items-start relative">
        <div className="w-8 h-8 rounded-full bg-brand-500 flex items-center justify-center shrink-0">
          <Heart size={16} className="text-white" />
        </div>
        <p className="text-sm text-surface-700 leading-relaxed">
          <strong className="text-surface-900">{t('step3.contextLead')}</strong>{' '}
          {t('step3.contextBody')}
        </p>
      </div>
    </div>
  )
}

function ReadinessCard({ readiness }: { readiness: ReturnType<typeof buildReportReadiness> }) {
  const { t } = useLanguage()
  return (
    <section
      aria-label={t('step3.readiness')}
      className={`rounded-xl border px-4 py-3 ${
        readiness.level === 'needs-attention'
          ? 'border-warning-200 bg-warning-50'
          : 'border-brand-200 bg-white'
      }`}
    >
      <h2 className="text-sm font-semibold text-surface-900">{t('step3.readiness')}</h2>
      <div className="mt-2 space-y-2">
        {readiness.lines.map((line) => (
          <p key={line} className="text-sm leading-relaxed text-surface-700">
            {t(line)}
          </p>
        ))}
      </div>
    </section>
  )
}

const LOCATION_CONFIDENCE_KEYS: Record<ReportData['locationConfidence'], MessageKey> = {
  exact: 'confidence.exact',
  approximate: 'confidence.approximate',
  manual: 'confidence.manual',
}

function manualLocationLabel(reportData: ReportData): string {
  if (reportData.municipalityLabel) {
    return `${reportData.municipalityLabel}${reportData.barangayId ? `, ${reportData.barangayId}` : ''}`
  }
  return `${reportData.location.lat.toFixed(5)}, ${reportData.location.lng.toFixed(5)}`
}

function SummaryHeader({ onBack }: { onBack: () => void }) {
  const { t } = useLanguage()
  return (
    <div className="px-4 py-3 border-b border-surface-200 flex items-center justify-between">
      <h2 className="text-sm font-semibold text-surface-700">{t('step3.summary')}</h2>
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1.5 text-xs font-medium text-brand-500 min-h-[44px] px-1"
        aria-label={t('step3.editAria')}
      >
        <Pencil size={12} />
        {t('step3.edit')}
      </button>
    </div>
  )
}

function SummaryIncidentRow({
  reportData,
  incident,
  Icon,
}: {
  reportData: ReportData
  incident: IncidentType | undefined
  Icon: IconComponent
}) {
  const { t } = useLanguage()
  return (
    <div className="px-4 py-4 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <Icon size={20} className="text-surface-400" />
        <div>
          <p className="text-xs text-surface-400">{t('step3.incidentType')}</p>
          <p className="text-sm font-semibold text-surface-900">
            {incident ? t(incident.labelKey) : reportData.reportType}
          </p>
        </div>
      </div>
    </div>
  )
}

function SummaryWhatHappenedRow({ reportData }: { reportData: ReportData }) {
  const { t } = useLanguage()
  return (
    <div className="px-4 py-4">
      <p className="text-xs text-surface-400">{t('step3.whatHappened')}</p>
      <p className="mt-1 text-sm font-semibold text-surface-900">{reportData.description}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-surface-50 px-3 py-2">
          <p className="text-xs text-surface-400">{t('step3.peopleInjured')}</p>
          <p className="text-sm font-semibold text-surface-900">
            {reportData.peopleInjured ? t('common.yes') : t('common.no')}
          </p>
        </div>
        <div className="rounded-lg bg-surface-50 px-3 py-2">
          <p className="text-xs text-surface-400">{t('step3.peopleTrapped')}</p>
          <p className="text-sm font-semibold text-surface-900">
            {reportData.peopleTrapped ? t('common.yes') : t('common.no')}
          </p>
        </div>
      </div>
      <RescueSummary rescue={reportData.rescue} />
      {reportData.urgencyReason && (
        <p className="mt-2 text-xs text-surface-500">{reportData.urgencyReason}</p>
      )}
    </div>
  )
}

function RescueSummary({ rescue }: { rescue: RescueDetails | undefined }) {
  const { t } = useLanguage()
  if (!rescue) return null
  const count = rescue.peopleNeedingHelp
  const people = [
    count === undefined ? '' : count === 1 ? t('step3.onePerson') : t('step3.nPeople', { count }),
    ...(rescue.vulnerableGroups ?? []).map((group) => t(`rescue.vulnerable.${group}`)),
    rescue.peoplePosition ? t(`rescue.position.${rescue.peoplePosition}`) : '',
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <>
      {people && <p className="mt-2 text-sm font-semibold text-surface-900">{people}</p>}
      {rescue.reporterOnScene === false && (
        <p className="mt-1 text-xs text-surface-500">{t('step3.notWithThem')}</p>
      )}
    </>
  )
}

function SummaryLocationRow({ reportData }: { reportData: ReportData }) {
  const { t } = useLanguage()
  return (
    <div className="px-4 py-4 flex items-start justify-between">
      <div className="flex items-start gap-3">
        <MapPin size={20} className="text-surface-400 mt-0.5" />
        <div>
          <p className="text-xs text-surface-400">{t('step2.location')}</p>
          <p className="text-sm font-semibold text-surface-900">
            {reportData.locationMethod === 'manual'
              ? manualLocationLabel(reportData)
              : `${reportData.location.lat.toFixed(5)}, ${reportData.location.lng.toFixed(5)}`}
          </p>
          {reportData.nearestLandmark && (
            <p className="text-xs text-surface-500 mt-0.5">{reportData.nearestLandmark}</p>
          )}
          <p className="text-xs text-surface-400 mt-0.5">
            {reportData.locationMethod === 'gps'
              ? t('step3.gpsCoordinates')
              : t('step3.manualLocation')}
          </p>
          <p className="text-xs text-surface-500 mt-0.5">
            {t('step3.confidence', {
              level: t(LOCATION_CONFIDENCE_KEYS[reportData.locationConfidence]),
            })}
          </p>
        </div>
      </div>
    </div>
  )
}

function SummaryPhotoRow({ reportData }: { reportData: ReportData }) {
  const { t } = useLanguage()
  return (
    <div className="px-4 py-4 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <Image size={20} className="text-surface-400" />
        <div>
          <p className="text-xs text-surface-400">{t('step3.photo')}</p>
          <p className="text-sm font-semibold text-surface-900">
            {reportData.photoAttached ? t('step3.attached') : t('step3.notAttached')}
          </p>
        </div>
      </div>
    </div>
  )
}

function SummaryContactRow({ reportData }: { reportData: ReportData }) {
  const { t } = useLanguage()
  return (
    <div className="px-4 py-4 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <User size={20} className="text-surface-400" />
        <div>
          <p className="text-xs text-surface-400">{t('step3.contact')}</p>
          <p className="text-sm font-semibold text-surface-900">{reportData.reporterName}</p>
          <p className="text-xs text-surface-500">{reportData.reporterMsisdn}</p>
        </div>
      </div>
    </div>
  )
}

function SummaryCard({
  reportData,
  incident,
  Icon,
  onBack,
}: {
  reportData: ReportData
  incident: IncidentType | undefined
  Icon: IconComponent
  onBack: () => void
}) {
  return (
    <div className="bg-white rounded-xl border border-surface-200 overflow-hidden">
      <SummaryHeader onBack={onBack} />
      <div className="divide-y divide-surface-100">
        <SummaryIncidentRow reportData={reportData} incident={incident} Icon={Icon} />
        <SummaryWhatHappenedRow reportData={reportData} />
        <SummaryLocationRow reportData={reportData} />
        <SummaryPhotoRow reportData={reportData} />
        <SummaryContactRow reportData={reportData} />
      </div>
    </div>
  )
}

function SubmitActions({
  consent,
  hasConfirmed,
  isSubmitting,
  onConsentChange,
  onConfirmChange,
  onSubmit,
}: {
  consent: boolean
  hasConfirmed: boolean
  isSubmitting: boolean
  onConsentChange: (checked: boolean) => void
  onConfirmChange: (checked: boolean) => void
  onSubmit: () => void
}) {
  const { language, t } = useLanguage()
  // English keeps its Filipino gloss; in Filipino the text already is that.
  const isEnglish = language === 'en'
  return (
    <div className="sticky bottom-0 z-float bg-surface-100/90 border-t border-surface-200 px-5 py-4 space-y-3">
      <label htmlFor="consent-checkbox-bottom" className="flex items-start gap-3 cursor-pointer">
        <div className="mt-0.5">
          <input
            id="consent-checkbox-bottom"
            name="consent"
            type="checkbox"
            checked={consent}
            onChange={(event) => {
              onConsentChange(event.currentTarget.checked)
            }}
            className="w-5 h-5 rounded border-2 border-brand-300 text-brand-500 focus:ring-brand-500 accent-brand-500"
          />
        </div>
        <span className="text-sm text-surface-700 leading-relaxed">
          {t('step3.consent')}
          {isEnglish && (
            <>
              {' '}
              <em className="text-surface-500">Kumpirmo ko na totoo ang ulat na ito.</em>
            </>
          )}
        </span>
      </label>

      {consent && (
        <div className="bg-warning-50 border border-warning-200 rounded-xl p-4 flex gap-3 items-start">
          <AlertCircle size={24} className="text-warning-600 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-surface-900 m-0">
              {t('step3.realQuestion')}
            </h2>
            <p className="text-sm text-surface-700 m-0">{t('step3.falseWarning')}</p>
            {isEnglish && (
              <p className="text-sm text-surface-600 italic m-0">
                Ang maling ulat ay nakakaantala ng tulong sa mga tunay na nangangailangan.
              </p>
            )}
            <label className="flex items-start gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={hasConfirmed}
                onChange={(event) => {
                  onConfirmChange(event.currentTarget.checked)
                }}
                className="w-4 h-4 rounded border-2 border-warning-300 text-brand-500 focus:ring-brand-500 accent-brand-500 mt-0.5"
              />
              <span className="text-sm text-surface-700">{t('step3.realConfirm')}</span>
            </label>
          </div>
        </div>
      )}

      <Button
        variant="primary"
        fullWidth
        onClick={onSubmit}
        disabled={!consent || !hasConfirmed || isSubmitting}
      >
        {isSubmitting ? (
          <span className="flex items-center gap-2">
            <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            {t('common.sending')}
          </span>
        ) : (
          t('step3.submit')
        )}
      </Button>
    </div>
  )
}

export function Step3Review({
  onBack,
  onSubmit,
  reportData,
  isSubmitting = false,
}: Step3ReviewProps) {
  const { language } = useLanguage()
  const [consent, setConsent] = useState(false)
  const [hasConfirmed, setHasConfirmed] = useState(false)
  const hasSubmittedRef = useRef(false)

  const incident = INCIDENT_TYPES.find((type) => type.value === reportData.reportType)
  const Icon = incident?.Icon ?? AlertTriangle
  const readiness = buildReportReadiness(reportData)

  const handleSubmit = () => {
    if (!consent || !hasConfirmed || hasSubmittedRef.current) return
    hasSubmittedRef.current = true
    onSubmit()
  }

  return (
    <div lang={language} className="min-h-[100dvh] bg-surface-100 flex flex-col">
      <WizardHeader titleKey="step3.title" step={3} onBack={onBack} />

      <div className="flex-1 overflow-y-auto no-scrollbar px-5 py-4 space-y-6">
        <SubmissionContextBanner />
        <ReadinessCard readiness={readiness} />
        <SummaryCard reportData={reportData} incident={incident} Icon={Icon} onBack={onBack} />
      </div>

      <SubmitActions
        consent={consent}
        hasConfirmed={hasConfirmed}
        isSubmitting={isSubmitting}
        onConsentChange={setConsent}
        onConfirmChange={setHasConfirmed}
        onSubmit={handleSubmit}
      />
    </div>
  )
}
