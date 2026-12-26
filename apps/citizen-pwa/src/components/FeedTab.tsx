import { useEffect, useMemo, useState, type SyntheticEvent } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Flag,
  Info,
  MapPin,
  Send,
  ShieldCheck,
  User,
} from 'lucide-react'
import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'
import { useSituationUpdates } from '../hooks/useSituationUpdates.js'
import { useOnlineStatus } from '../hooks/useOnlineStatus.js'
import { hasFirebaseConfig } from '../services/firebase.js'
import { compactTimeKey } from '../lib/time-ago.js'
import { useLanguage } from '../hooks/useLanguage.js'
import type { Language, MessageKey } from '../utils/translations.js'
import {
  createSituationUpdate,
  reportSituationUpdate,
  type SituationCondition,
  type SituationHazardType,
  type SituationUpdate,
} from '../services/situation-updates.js'

function locationLabel(update: SituationUpdate): string {
  return `${update.barangayLabel ? `${update.barangayLabel}, ` : ''}${update.municipalityLabel}`
}

function humanize(value: string): string {
  const words = value.split('_').join(' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function feedStatusLabel({
  loading,
  error,
  isOnline,
  lastUpdatedAt,
  now,
}: {
  loading: boolean
  error: unknown
  isOnline: boolean
  lastUpdatedAt: number | null
  now: number
}): { key: MessageKey; time?: { key: MessageKey; count: number } } {
  if (loading) return { key: 'feed.status.connecting' }
  if (error) return { key: 'feed.status.stale' }
  if (!isOnline) return { key: 'feed.status.offline' }
  if (lastUpdatedAt) return { key: 'feed.status.updated', time: compactTimeKey(lastUpdatedAt, now) }
  return { key: 'feed.status.waiting' }
}

function missingComposerFields({
  municipalityLabel,
  hazardType,
  condition,
  body,
}: {
  municipalityLabel: string
  hazardType: SituationHazardType | ''
  condition: SituationCondition | ''
  body: string
}): MessageKey[] {
  const missing: MessageKey[] = []
  if (!municipalityLabel) missing.push('feed.composer.missingMunicipality')
  if (!hazardType) missing.push('feed.composer.missingHazard')
  if (!condition) missing.push('feed.composer.missingCondition')
  if (body.trim().length < 3) missing.push('feed.composer.missingBody')
  return missing
}

// "a, b, and c" / "a, b, at c": the platform knows each language's list rules.
function sentenceList(items: string[], language: Language): string {
  return new Intl.ListFormat(language, { style: 'long', type: 'conjunction' }).format(items)
}

const HAZARD_OPTIONS: { value: SituationHazardType; labelKey: MessageKey }[] = [
  { value: 'typhoon', labelKey: 'hazardType.typhoon' },
  { value: 'flood', labelKey: 'hazardType.flood' },
  { value: 'storm_surge', labelKey: 'hazardType.storm_surge' },
  { value: 'landslide', labelKey: 'hazardType.landslide' },
  { value: 'earthquake', labelKey: 'hazardType.earthquake' },
  { value: 'fire', labelKey: 'hazardType.fire' },
  { value: 'medical', labelKey: 'hazardType.medical' },
  { value: 'power_outage', labelKey: 'hazardType.power_outage' },
  { value: 'road_blocked', labelKey: 'hazardType.road_blocked' },
  { value: 'other', labelKey: 'hazardType.other' },
]

const CONDITION_OPTIONS: { value: SituationCondition; labelKey: MessageKey }[] = [
  { value: 'safe', labelKey: 'condition.safe' },
  { value: 'light_rain', labelKey: 'condition.light_rain' },
  { value: 'heavy_rain', labelKey: 'condition.heavy_rain' },
  { value: 'flooding', labelKey: 'condition.flooding' },
  { value: 'strong_wind', labelKey: 'condition.strong_wind' },
  { value: 'needs_help', labelKey: 'condition.needs_help' },
  { value: 'blocked_road', labelKey: 'condition.blocked_road' },
  { value: 'power_outage', labelKey: 'condition.power_outage' },
  { value: 'other', labelKey: 'condition.other' },
]

// A post written by a newer app version can carry a value this one does not
// know yet: show it readable rather than blank.
function optionLabel(
  options: readonly { value: string; labelKey: MessageKey }[],
  value: string,
  t: (key: MessageKey) => string,
): string {
  const option = options.find((candidate) => candidate.value === value)
  return option ? t(option.labelKey) : humanize(value)
}

const SITUATION_DRAFT_KEY = 'bantayog_situation_update_draft'

interface SituationDraft {
  municipalityLabel: string
  barangayLabel: string
  hazardType: SituationHazardType | ''
  condition: SituationCondition | ''
  body: string
}

function loadSituationDraft(): SituationDraft | null {
  try {
    const raw = localStorage.getItem(SITUATION_DRAFT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const data = parsed as Record<string, unknown>
    if (
      typeof data.municipalityLabel !== 'string' ||
      typeof data.barangayLabel !== 'string' ||
      typeof data.hazardType !== 'string' ||
      typeof data.condition !== 'string' ||
      typeof data.body !== 'string'
    ) {
      return null
    }
    const isValidMunicipality =
      data.municipalityLabel === '' ||
      CAMARINES_NORTE_MUNICIPALITIES.some(
        (municipality) => municipality.label === data.municipalityLabel,
      )
    const isValidHazard =
      data.hazardType === '' || HAZARD_OPTIONS.some((option) => option.value === data.hazardType)
    const isValidCondition =
      data.condition === '' || CONDITION_OPTIONS.some((option) => option.value === data.condition)
    if (
      !isValidMunicipality ||
      !isValidHazard ||
      !isValidCondition ||
      data.barangayLabel.length > 80 ||
      data.body.length > 500
    ) {
      return null
    }
    return data as unknown as SituationDraft
  } catch (err: unknown) {
    console.warn('Failed to load situation update draft', err)
    return null
  }
}

function saveSituationDraft(draft: SituationDraft): void {
  try {
    localStorage.setItem(SITUATION_DRAFT_KEY, JSON.stringify(draft))
  } catch (err: unknown) {
    console.warn('Failed to save situation update draft', err)
  }
}

function initialMunicipality(draft: SituationDraft | null, selectedMunicipality: string): string {
  if (!draft?.municipalityLabel) return selectedMunicipality
  return draft.municipalityLabel
}

// Place names are proper nouns and stay as they are in every language.
const MUNICIPALITY_NAMES: string[] = CAMARINES_NORTE_MUNICIPALITIES.map((m) => m.label).sort(
  (a, b) => a.localeCompare(b),
)
const PUBLIC_REPORT_FEED_WINDOW_MS = 24 * 60 * 60 * 1000
const MUNICIPALITY_LABEL_TO_ID = Object.fromEntries(
  CAMARINES_NORTE_MUNICIPALITIES.map((municipality) => [municipality.label, municipality.id]),
)

function CommunityPulse({ updates }: { updates: SituationUpdate[] }) {
  const needsHelpCount = updates.filter((update) => update.condition === 'needs_help').length
  const areaCount = new Set(updates.map((update) => update.municipalityLabel)).size
  const { t } = useLanguage()

  return (
    <section
      aria-label={t('feed.pulse.aria')}
      className="mx-3 mb-2 rounded-xl border border-surface-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
          <ShieldCheck size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <h2 className="m-0 text-sm font-bold text-surface-900">{t('feed.pulse.title')}</h2>
            <span className="text-[11px] font-semibold text-success-600">
              {t('feed.pulse.live')}
            </span>
          </div>
          <p className="m-0 mt-1 text-xs leading-relaxed text-surface-500">
            {t('feed.pulse.body')}
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div>
              <p className="m-0 text-base font-bold text-surface-900">
                {t(updates.length === 1 ? 'feed.pulse.updatesOne' : 'feed.pulse.updatesMany', {
                  count: updates.length,
                })}
              </p>
              <p className="m-0 text-[10px] text-surface-500">{t('feed.pulse.shared')}</p>
            </div>
            <div>
              <p className="m-0 text-base font-bold text-danger-600">
                {t('feed.pulse.needsHelp', { count: needsHelpCount })}
              </p>
              <p className="m-0 text-[10px] text-surface-500">{t('feed.pulse.needsAttention')}</p>
            </div>
            <div>
              <p className="m-0 text-base font-bold text-brand-600">
                {t(areaCount === 1 ? 'feed.pulse.areasOne' : 'feed.pulse.areasMany', {
                  count: areaCount,
                })}
              </p>
              <p className="m-0 text-[10px] text-surface-500">{t('feed.pulse.active')}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function FeedStatus({
  loading,
  error,
  isOnline,
  lastUpdatedAt,
  now,
  onRetry,
}: {
  loading: boolean
  error: unknown
  isOnline: boolean
  lastUpdatedAt: number | null
  now: number
  onRetry: () => void
}) {
  const { t } = useLanguage()
  const status = feedStatusLabel({ loading, error, isOnline, lastUpdatedAt, now })
  const label = t(
    status.key,
    status.time ? { time: t(status.time.key, { count: status.time.count }) } : undefined,
  )
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-2 flex min-h-11 items-center justify-between gap-3 rounded-lg bg-surface-100 px-3 text-xs font-semibold text-surface-600"
    >
      <span>{label}</span>
      {error ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 rounded-full border border-surface-200 bg-white px-3 text-xs font-bold text-surface-800"
        >
          {t('common.tryAgain')}
        </button>
      ) : null}
    </div>
  )
}

function SituationComposer({
  firebaseConfigured,
  isOnline,
  selectedMunicipality,
  onPosted,
  onClose,
}: {
  firebaseConfigured: boolean
  isOnline: boolean
  selectedMunicipality: string
  onPosted: (message: MessageKey) => void
  onClose: () => void
}) {
  const { language, t } = useLanguage()
  const [savedDraft] = useState(loadSituationDraft)
  const [municipalityLabel, setMunicipalityLabel] = useState(
    initialMunicipality(savedDraft, selectedMunicipality),
  )
  const [barangayLabel, setBarangayLabel] = useState(savedDraft?.barangayLabel ?? '')
  const [hazardType, setHazardType] = useState<SituationHazardType | ''>(
    savedDraft?.hazardType ?? '',
  )
  const [condition, setCondition] = useState<SituationCondition | ''>(savedDraft?.condition ?? '')
  const [body, setBody] = useState(savedDraft?.body ?? '')
  const [submitState, setSubmitState] = useState<'idle' | 'posting' | 'posted' | 'error'>('idle')
  const trimmedBody = body.trim()
  const missingFields = missingComposerFields({ municipalityLabel, hazardType, condition, body })
  const canPost =
    firebaseConfigured &&
    isOnline &&
    municipalityLabel !== '' &&
    hazardType !== '' &&
    condition !== '' &&
    trimmedBody.length >= 3 &&
    submitState !== 'posting'

  useEffect(() => {
    saveSituationDraft({ municipalityLabel, barangayLabel, hazardType, condition, body })
  }, [municipalityLabel, barangayLabel, hazardType, condition, body])

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!canPost) return
    setSubmitState('posting')
    try {
      const trimmedBarangay = barangayLabel.trim()
      await createSituationUpdate({
        municipalityId: MUNICIPALITY_LABEL_TO_ID[municipalityLabel] ?? municipalityLabel,
        municipalityLabel,
        ...(trimmedBarangay ? { barangayLabel: trimmedBarangay } : {}),
        hazardType,
        condition,
        body: trimmedBody,
      })
      setBody('')
      setBarangayLabel('')
      setSubmitState('posted')
      onPosted('feed.notice.posted')
    } catch (err: unknown) {
      console.error('Failed to post situation update', err)
      setSubmitState('error')
      onPosted('feed.notice.postFailed')
    }
  }

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(event)
      }}
      className="mx-3 mb-2 rounded-xl border border-surface-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-full bg-surface-900 text-white flex items-center justify-center shrink-0">
          <MapPin size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-sm font-bold text-surface-900">{t('feed.composer.title')}</h2>
          <p className="m-0 mt-1 text-xs text-surface-500">{t('feed.composer.subtitle')}</p>
          <div className="m-0 mt-2 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-1 text-[11px] font-medium text-brand-700">
              <Info size={12} /> {t('feed.composer.communityOnly')}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-surface-100 px-2 py-1 text-[11px] font-medium text-surface-600">
              <ShieldCheck size={12} /> {t('feed.composer.public')}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="text-[11px] font-semibold text-surface-600">
          {t('feed.composer.municipality')}
          <select
            aria-label={t('feed.composer.municipality')}
            value={municipalityLabel}
            onChange={(event) => {
              setMunicipalityLabel(event.target.value)
            }}
            className="mt-1 h-11 w-full rounded-lg border border-surface-200 bg-white px-2 text-sm text-surface-900"
          >
            <option value="">{t('feed.composer.selectMunicipality')}</option>
            {MUNICIPALITY_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-semibold text-surface-600">
          {t('feed.composer.barangay')}
          <input
            aria-label={t('feed.composer.barangayAria')}
            value={barangayLabel}
            onChange={(event) => {
              setBarangayLabel(event.target.value)
            }}
            placeholder={t('feed.composer.optional')}
            maxLength={80}
            className="mt-1 h-11 w-full rounded-lg border border-surface-200 bg-white px-3 text-sm text-surface-900"
          />
        </label>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-[11px] font-semibold text-surface-600">
          {t('feed.composer.hazard')}
          <select
            aria-label={t('feed.composer.hazard')}
            value={hazardType}
            onChange={(event) => {
              setHazardType(event.target.value as SituationHazardType)
            }}
            className="mt-1 h-11 w-full rounded-lg border border-surface-200 bg-white px-2 text-sm text-surface-900"
          >
            <option value="">{t('feed.composer.selectHazard')}</option>
            {HAZARD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-semibold text-surface-600">
          {t('feed.composer.condition')}
          <select
            aria-label={t('feed.composer.condition')}
            value={condition}
            onChange={(event) => {
              setCondition(event.target.value as SituationCondition)
            }}
            className="mt-1 h-11 w-full rounded-lg border border-surface-200 bg-white px-2 text-sm text-surface-900"
          >
            <option value="">{t('feed.composer.selectCondition')}</option>
            {CONDITION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="mt-3 block text-[11px] font-semibold text-surface-600">
        {t('feed.composer.update')}
        <textarea
          aria-label={t('feed.composer.updateAria')}
          value={body}
          onChange={(event) => {
            setBody(event.target.value.slice(0, 500))
            if (submitState !== 'posting') setSubmitState('idle')
          }}
          placeholder={t('feed.composer.placeholder')}
          rows={3}
          className="mt-1 w-full resize-none rounded-lg border border-surface-200 bg-white px-3 py-2 text-sm leading-relaxed text-surface-900"
        />
      </label>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-[11px] text-surface-500">{String(trimmedBody.length)}/500</span>
        {!isOnline ? (
          <span className="text-[11px] font-medium text-warning-600">
            {t('feed.composer.offline')}
          </span>
        ) : missingFields.length > 0 ? (
          <span className="text-[11px] font-medium text-surface-500">
            {t('feed.composer.missing', {
              list: sentenceList(
                missingFields.map((key) => t(key)),
                language,
              ),
            })}
          </span>
        ) : (
          <span className="text-[11px] font-medium text-success-600">
            {t('feed.composer.ready')}
          </span>
        )}
        {!firebaseConfigured && (
          <span className="text-[11px] font-medium text-warning-600">
            {t('feed.composer.unavailable')}
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          className="ml-auto min-h-11 rounded-full border-none bg-transparent px-3 text-sm font-semibold text-surface-600"
        >
          {t('common.close')}
        </button>
        <button
          type="submit"
          disabled={!canPost}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border-none bg-brand-600 px-4 text-sm font-bold text-white disabled:bg-surface-200 disabled:text-surface-500"
        >
          <Send size={15} />
          {t(submitState === 'posting' ? 'feed.composer.posting' : 'feed.composer.post')}
        </button>
      </div>
    </form>
  )
}

function FeedCard({
  update,
  onReport,
  reporting,
  position,
  setSize,
}: {
  update: SituationUpdate
  onReport: () => void
  reporting: boolean
  position: number
  setSize: number
}) {
  const { t } = useLanguage()
  const hazardLabel = optionLabel(HAZARD_OPTIONS, update.hazardType, t)
  const conditionLabel = optionLabel(CONDITION_OPTIONS, update.condition, t)
  const location = locationLabel(update)
  const heading = t('feed.card.heading', { hazard: hazardLabel, location })
  const createdAgo = compactTimeKey(update.createdAt)
  const headingId = `feed-post-${update.id}`
  const needsHelp = update.condition === 'needs_help'

  return (
    <article
      aria-labelledby={headingId}
      aria-posinset={position}
      aria-setsize={setSize}
      className="bg-white rounded-xl mx-3 my-2 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.05)] border border-surface-100 motion-fade-in card-hover"
    >
      <div className="flex items-start gap-3 p-4 pb-2">
        <span
          aria-hidden="true"
          className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 bg-brand-50 text-brand-600"
        >
          <AlertTriangle size={18} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-start gap-2">
            <div className="min-w-0">
              <p className="m-0 font-semibold text-surface-900 text-sm leading-snug">
                {t('feed.card.citizen')}
              </p>
              <p className="mt-0.5 mb-0 text-xs text-surface-500 flex items-center gap-1">
                <span>{t(createdAgo.key, { count: createdAgo.count })}</span>
                <span aria-hidden="true">·</span>
                <MapPin size={11} className="inline flex-shrink-0" />
                <span className="truncate">{location}</span>
              </p>
            </div>
            <span className="flex-shrink-0 text-xs text-surface-500">
              {t('feed.card.unverified')}
            </span>
          </div>
        </div>
      </div>

      <div className="px-4 pb-3">
        <h2 id={headingId} className="m-0 text-base font-bold leading-snug text-surface-900">
          {heading}
        </h2>
        <p className="m-0 mt-2 whitespace-pre-wrap text-sm leading-relaxed text-surface-700">
          {update.body}
        </p>
      </div>

      <div className="border-t border-surface-100 px-4 py-2 flex items-center gap-2">
        <span
          className={
            needsHelp
              ? 'inline-flex items-center gap-1 rounded-full bg-danger-50 px-2 py-0.5 text-xs font-semibold text-danger-700'
              : 'inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700'
          }
        >
          {needsHelp ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
          {conditionLabel}
        </span>
        <span className="rounded-full bg-surface-100 px-2 py-0.5 text-xs font-semibold text-surface-600">
          {hazardLabel}
        </span>
      </div>

      <div className="grid grid-cols-2 border-t border-surface-100">
        <div className="flex min-h-11 items-center justify-center gap-1 text-xs font-semibold text-surface-500">
          <Info size={14} />
          {t('feed.card.areaContext')}
        </div>
        <button
          type="button"
          onClick={onReport}
          disabled={reporting}
          aria-label={t('feed.card.reportAria', { title: heading })}
          className="inline-flex min-h-11 items-center justify-center gap-1 bg-white border-none border-l border-surface-100 text-sm font-semibold text-surface-600 active:bg-surface-50 cursor-pointer disabled:text-surface-400"
        >
          <Flag size={14} />
          {t(reporting ? 'feed.card.reporting' : 'feed.card.report')}
        </button>
      </div>
    </article>
  )
}

function SkeletonCard() {
  return (
    <div className="bg-white rounded-xl mx-3 my-2 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.05)] w-[calc(100%-1.5rem)]">
      <div className="p-4 flex gap-3">
        <div className="w-10 h-10 rounded-full shimmer-gradient flex-shrink-0" />
        <div className="flex-1">
          <div className="h-3.5 w-[55%] rounded shimmer-gradient mb-2" />
          <div className="h-3 w-[40%] rounded shimmer-gradient mb-3" />
          <div className="h-4 w-14 rounded-full shimmer-gradient" />
        </div>
      </div>
    </div>
  )
}

export function FeedTab() {
  const [filters, setFilters] = useState({ municipality: '' })
  const { language, t } = useLanguage()
  // A key, not text: a notice still on screen follows a language switch.
  const [notice, setNotice] = useState<MessageKey | null>(null)
  const [reportingId, setReportingId] = useState<string | null>(null)
  const [isComposerOpen, setIsComposerOpen] = useState(false)
  const [feedClock, setFeedClock] = useState(() => Date.now())
  const firebaseConfigured = hasFirebaseConfig()
  const { navigatorOnline } = useOnlineStatus()
  const { updates, loading, error, lastUpdatedAt, retry } = useSituationUpdates(filters)
  const visibleUpdates = useMemo(
    () =>
      updates.filter((update) => {
        const age = feedClock - update.createdAt
        return Number.isFinite(age) && age >= 0 && age <= PUBLIC_REPORT_FEED_WINDOW_MS
      }),
    [feedClock, updates],
  )

  useEffect(() => {
    const interval = setInterval(() => {
      setFeedClock(Date.now())
    }, 60_000)
    return () => {
      clearInterval(interval)
    }
  }, [])

  async function handleReport(updateId: string): Promise<void> {
    if (reportingId) return
    setReportingId(updateId)
    try {
      // The reason is read by moderators, not the citizen: keep it in English.
      await reportSituationUpdate(updateId, 'Needs review')
      setNotice('feed.notice.reported')
    } catch (err: unknown) {
      console.error('Failed to report situation update', err)
      setNotice('feed.notice.reportFailed')
    } finally {
      setReportingId(null)
    }
  }

  return (
    <div
      lang={language}
      className="h-full overflow-y-auto"
      style={{ WebkitOverflowScrolling: 'touch' }}
    >
      <div className="sticky top-0 z-20 bg-surface-50/90 px-4 py-3 flex flex-col border-b border-surface-200">
        <div className="flex items-center justify-between">
          <h1 className="text-[20px] font-bold text-surface-900 m-0">{t('feed.title')}</h1>
        </div>
        <div
          role="group"
          aria-label={t('feed.filterAria')}
          className="flex gap-2 overflow-x-auto pb-1 mt-3 no-scrollbar"
        >
          {['', ...MUNICIPALITY_NAMES].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filters.municipality === value}
              onClick={() => {
                setFilters({ municipality: value })
              }}
              className={
                filters.municipality === value
                  ? 'bg-surface-900 text-white rounded-full px-3 py-1.5 min-h-11 min-w-11 text-xs font-medium flex-shrink-0 border-none cursor-pointer whitespace-nowrap'
                  : 'bg-surface-100 text-surface-600 rounded-full px-3 py-1.5 min-h-11 min-w-11 text-xs font-medium flex-shrink-0 border-none cursor-pointer whitespace-nowrap'
              }
            >
              {value || t('feed.filterAll')}
            </button>
          ))}
        </div>
        <FeedStatus
          loading={loading}
          error={error}
          isOnline={navigatorOnline}
          lastUpdatedAt={lastUpdatedAt}
          now={feedClock}
          onRetry={retry}
        />
      </div>

      <div className="py-3 pb-24">
        {!isComposerOpen ? (
          <button
            type="button"
            onClick={() => {
              setIsComposerOpen(true)
            }}
            className="mx-3 mb-3 flex min-h-14 w-[calc(100%-1.5rem)] items-center gap-3 rounded-xl border border-surface-200 bg-white px-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.05)] active:scale-[0.98] transition-transform"
          >
            <div className="w-9 h-9 rounded-full bg-brand-100 flex items-center justify-center shrink-0">
              <User size={18} className="text-brand-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-surface-900 m-0">{t('feed.compose')}</p>
            </div>
            <ChevronRight size={18} className="text-surface-400 shrink-0" />
          </button>
        ) : null}

        {isComposerOpen ? (
          <SituationComposer
            key={filters.municipality || 'all'}
            firebaseConfigured={firebaseConfigured}
            isOnline={navigatorOnline}
            selectedMunicipality={filters.municipality}
            onPosted={setNotice}
            onClose={() => {
              setIsComposerOpen(false)
            }}
          />
        ) : null}

        {notice && (
          <div
            role="status"
            className="mx-3 mb-2 rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700"
          >
            {t(notice)}
          </div>
        )}

        {loading ? (
          <div role="status" aria-live="polite">
            <span className="sr-only">{t('feed.loading')}</span>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : error && visibleUpdates.length === 0 ? (
          <div
            role="alert"
            className="mx-3 mt-2 p-4 rounded-xl bg-red-100 text-red-800 text-center text-sm"
          >
            <p className="m-0 mb-1 font-bold">{t('feed.error')}</p>
            {language === 'en' ? (
              <p lang="fil" className="m-0 text-xs">
                Hindi makuha ang mga update. Subukan ulit.
              </p>
            ) : null}
          </div>
        ) : visibleUpdates.length === 0 ? (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="flex flex-col items-center justify-center min-h-[38vh] text-surface-500 px-4"
          >
            <span className="text-surface-400 mb-3">
              <Info size={40} />
            </span>
            <p className="m-0 mb-1 font-bold text-surface-900 text-[15px]">{t('feed.empty')}</p>
            <p className="m-0 text-[13px] text-surface-600 text-center">
              {filters.municipality
                ? t('feed.emptyMunicipality', { municipality: filters.municipality })
                : t('feed.emptyAll')}
              {language === 'en' ? (
                <span lang="fil" className="block text-xs text-surface-500 mt-1 italic">
                  Magbahagi ng maikling update kung ligtas gawin.
                </span>
              ) : null}
            </p>
          </div>
        ) : (
          <>
            <CommunityPulse updates={visibleUpdates} />
            <div role="feed" aria-label={t('feed.feedAria')}>
              {visibleUpdates.map((update, index) => (
                <FeedCard
                  key={update.id}
                  update={update}
                  position={index + 1}
                  setSize={visibleUpdates.length}
                  reporting={reportingId === update.id}
                  onReport={() => {
                    void handleReport(update.id)
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
