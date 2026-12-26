import { useEffect, useState, type SyntheticEvent } from 'react'
import { Link } from 'react-router-dom'
import { Send, X } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { createSituationUpdate, type SituationCondition } from '../../services/situation-updates.js'
import type { MessageKey } from '../../utils/translations.js'
import { MUNI_LABELS_SORTED, MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { FIELD_CLASS } from '../field-class.js'
import { CONDITION_ORDER, CONDITIONS } from './conditions.js'
import {
  loadDraft,
  MAX_BARANGAY,
  MAX_BODY,
  saveDraft,
  type ComposerDraft,
} from './composer-draft.js'

function ConditionTiles({
  chosen,
  onChoose,
}: {
  chosen: SituationCondition | ''
  onChoose: (condition: SituationCondition) => void
}) {
  const { t } = useLanguage()
  return (
    <div
      role="group"
      aria-label={t('feed.composer.condition')}
      className="mt-4 grid grid-cols-3 gap-x-2 gap-y-4"
    >
      {CONDITION_ORDER.map((condition) => {
        const { icon: Icon, color, labelKey } = CONDITIONS[condition]
        const isChosen = chosen === condition
        return (
          <button
            key={condition}
            type="button"
            aria-pressed={isChosen}
            onClick={() => {
              onChoose(condition)
            }}
            className={`group flex flex-col items-center gap-1.5 border-0 bg-transparent p-0 text-center text-sm font-bold leading-tight text-surface-900 ${
              chosen && !isChosen ? 'opacity-55' : ''
            }`}
          >
            <span
              className={`chunky flex h-[60px] w-[60px] items-center justify-center rounded-[20px] pb-1 text-white group-active:translate-y-[3px] ${
                isChosen ? 'ring-4 ring-surface-900 ring-offset-2' : ''
              }`}
              style={{ backgroundColor: color }}
            >
              <Icon size={30} />
            </span>
            {t(labelKey)}
          </button>
        )
      })}
    </div>
  )
}

/** The one thing still missing, so the person is told one step at a time. */
function nextStep(
  draft: ComposerDraft,
  isOnline: boolean,
  isAvailable: boolean,
): MessageKey | null {
  if (!isAvailable) return 'feed.composer.unavailable'
  if (!draft.condition) return 'feed.composer.missingCondition'
  if (!draft.townId) return 'feed.composer.missingMunicipality'
  if (draft.body.trim().length < 3) return 'feed.composer.missingBody'
  return isOnline ? null : 'feed.composer.offline'
}

export function Composer({
  isAvailable,
  isOnline,
  townId,
  onPosted,
  onClose,
}: {
  isAvailable: boolean
  isOnline: boolean
  townId: string
  onPosted: (message: MessageKey) => void
  onClose: () => void
}) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState<ComposerDraft>(() => {
    const saved = loadDraft()
    // An unfinished post keeps its own town; a new one starts in the town on screen.
    return saved?.condition || saved?.body
      ? saved
      : { townId, barangayLabel: '', condition: '', body: '' }
  })
  const [isPosting, setIsPosting] = useState(false)
  const missing = nextStep(draft, isOnline, isAvailable)

  useEffect(() => {
    saveDraft(draft)
  }, [draft])

  function change(part: Partial<ComposerDraft>): void {
    setDraft((current) => ({ ...current, ...part }))
  }

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (missing || isPosting || !draft.condition) return
    setIsPosting(true)
    const barangayLabel = draft.barangayLabel.trim()
    try {
      await createSituationUpdate({
        municipalityId: draft.townId,
        municipalityLabel: MUNICIPALITY_LABELS[draft.townId] ?? draft.townId,
        ...(barangayLabel ? { barangayLabel } : {}),
        hazardType: CONDITIONS[draft.condition].hazardType,
        condition: draft.condition,
        body: draft.body.trim(),
      })
      saveDraft({ townId: draft.townId, barangayLabel: '', condition: '', body: '' })
      onPosted('feed.notice.posted')
      onClose()
    } catch (err: unknown) {
      console.error('Failed to post situation update', err)
      setIsPosting(false)
      onPosted('feed.notice.postFailed')
    }
  }

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(event)
      }}
      className="rounded-3xl bg-surface-100 p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="m-0 font-display text-[22px] font-extrabold leading-tight text-surface-900">
          {t('feed.composer.title')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-0 bg-white text-surface-900"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <ConditionTiles
        chosen={draft.condition}
        onChoose={(condition) => {
          change({ condition })
        }}
      />

      {draft.condition === 'needs_help' ? (
        <div role="alert" className="mt-4 rounded-2xl bg-[#FFE9E3] p-4 text-surface-900">
          <p className="m-0 text-base font-bold leading-snug">{t('feed.composer.notRescue')}</p>
          <Link
            to="/report"
            className="chunky mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-danger-600 px-4 pb-1 text-base font-bold text-white no-underline"
          >
            {t('feed.composer.askForHelp')}
          </Link>
        </div>
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <label className="text-sm font-bold text-surface-900">
          {t('feed.composer.municipality')}
          <select
            value={draft.townId}
            onChange={(event) => {
              change({ townId: event.target.value })
            }}
            className={FIELD_CLASS}
          >
            <option value="">{t('feed.composer.selectMunicipality')}</option>
            {MUNI_LABELS_SORTED.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold text-surface-900">
          {t('feed.composer.barangay')}
          <input
            aria-label={t('feed.composer.barangayAria')}
            value={draft.barangayLabel}
            onChange={(event) => {
              change({ barangayLabel: event.target.value })
            }}
            placeholder={t('feed.composer.optional')}
            maxLength={MAX_BARANGAY}
            className={FIELD_CLASS}
          />
        </label>
      </div>

      <label className="mt-4 block text-sm font-bold text-surface-900">
        {t('feed.composer.update')}
        <textarea
          value={draft.body}
          onChange={(event) => {
            change({ body: event.target.value.slice(0, MAX_BODY) })
          }}
          placeholder={t('feed.composer.placeholder')}
          rows={3}
          className={`${FIELD_CLASS} resize-none py-2.5 leading-relaxed`}
        />
      </label>

      <p className="m-0 mt-3 text-sm leading-snug text-surface-700">{t('feed.composer.public')}</p>
      {missing ? (
        <p role="status" className="m-0 mt-3 text-center text-sm font-bold text-surface-900">
          {t(missing)}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={missing !== null || isPosting}
        className="btn btn--primary btn--full mt-3"
      >
        <Send size={18} aria-hidden="true" />
        {t(isPosting ? 'feed.composer.posting' : 'feed.composer.post')}
      </button>
    </form>
  )
}
