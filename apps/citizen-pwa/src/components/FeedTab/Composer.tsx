import { useEffect, useState, type SyntheticEvent } from 'react'
import { Link } from 'react-router-dom'
import { Send, X } from 'lucide-react'
import type { PostingStop } from '@bantayog/shared-validators'
import { useLanguage } from '../../hooks/useLanguage.js'
import { stopFrom } from '../../lib/posting-stop.js'
import { createSituationUpdate, type SituationCondition } from '../../services/situation-updates.js'
import type { MessageKey } from '../../utils/translations.js'
import { MUNI_LABELS_SORTED, MUNICIPALITY_LABELS } from '../SubmitReportForm/location-constants.js'
import { ChosenRow } from '../ChosenRow.js'
import { ErrorNote } from '../ErrorNote.js'
import { pointToMissing } from '../point-to-missing.js'
import { FIELD_CLASS } from '../field-class.js'
import { AccountChoices } from './AccountSheet.js'
import { CONDITION_ORDER, CONDITIONS } from './conditions.js'
import { PostingStopped } from './PostingStopped.js'
import {
  loadDraft,
  MAX_BARANGAY,
  MAX_BODY,
  saveDraft,
  type ComposerDraft,
} from './composer-draft.js'

function ConditionTiles({
  options,
  onChoose,
}: {
  options: readonly SituationCondition[]
  onChoose: (condition: SituationCondition) => void
}) {
  const { t } = useLanguage()
  return (
    <div
      id="ask-condition"
      role="group"
      aria-label={t('feed.composer.condition')}
      className="mt-4 grid grid-cols-3 gap-x-2 gap-y-4"
    >
      {options.map((condition) => {
        const { icon: Icon, color, labelKey } = CONDITIONS[condition]
        return (
          <button
            key={condition}
            type="button"
            onClick={() => {
              onChoose(condition)
            }}
            className="group flex flex-col items-center gap-1.5 border-0 bg-transparent p-0 text-center text-sm font-bold leading-tight text-surface-900"
          >
            <span
              className="chunky flex h-[60px] w-[60px] items-center justify-center rounded-[20px] pb-1 text-white group-active:translate-y-[3px]"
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

function PlaceAndWords({
  draft,
  onChange: change,
}: {
  draft: ComposerDraft
  onChange: (part: Partial<ComposerDraft>) => void
}) {
  const { t } = useLanguage()
  return (
    <>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <label id="ask-post-town" className="text-sm font-bold text-surface-900">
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
    </>
  )
}

/** Why a post did not go through: the office stopped this person, or the line failed. */
type Failure = PostingStop | 'failed' | null

function PostButton({
  missing,
  failure,
  isPosting,
}: {
  missing: MessageKey | null
  failure: Failure
  isPosting: boolean
}) {
  const { t } = useLanguage()
  // To press it again would only be refused again. Another town brings it back.
  if (failure && failure !== 'failed') return <PostingStopped stop={failure} />
  return (
    <>
      {failure ? (
        <div className="mt-3">
          <ErrorNote message="feed.notice.postFailed" />
        </div>
      ) : null}
      {missing ? (
        <p role="status" className="m-0 mt-3 text-center text-sm font-bold text-surface-900">
          {t(missing)}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={isPosting}
        aria-disabled={missing !== null}
        className="btn btn--primary btn--full mt-3"
      >
        <Send size={18} aria-hidden="true" />
        {t(isPosting ? 'feed.composer.posting' : 'feed.composer.post')}
      </button>
    </>
  )
}

function NotARescue() {
  const { t } = useLanguage()
  return (
    <div role="alert" className="mt-4 rounded-2xl bg-[#FFE9E3] p-4 text-surface-900">
      <p className="m-0 text-base font-bold leading-snug">{t('feed.composer.notRescue')}</p>
      <Link
        to="/report"
        className="chunky mt-3 flex min-h-12 items-center justify-center rounded-2xl bg-danger-600 px-4 pb-1 text-base font-bold text-white no-underline"
      >
        {t('feed.composer.askForHelp')}
      </Link>
    </div>
  )
}

function Title({ onClose }: { onClose: () => void }) {
  const { t } = useLanguage()
  return (
    <div className="flex items-start justify-between gap-3">
      <h2 className="m-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900">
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
  )
}

/** The pictures to choose from, or the one that was chosen. */
function WhatItIsLike({
  condition,
  options,
  onChoose,
}: {
  condition: SituationCondition | ''
  options: readonly SituationCondition[]
  onChoose: (condition: SituationCondition | '') => void
}) {
  const { t } = useLanguage()
  if (!condition) return <ConditionTiles options={options} onChoose={onChoose} />
  const { icon, color, labelKey } = CONDITIONS[condition]
  return (
    <>
      <div className="mt-4">
        <ChosenRow
          icon={icon}
          color={color}
          label={t(labelKey)}
          onChange={() => {
            onChoose('')
          }}
        />
      </div>
      {condition === 'needs_help' ? <NotARescue /> : null}
    </>
  )
}

/** Said before anyone types, not after the server has refused. */
function AccountFirst({ condition }: { condition: SituationCondition | '' }) {
  const { t } = useLanguage()
  // Someone who needs help is sent to a report, which takes no account.
  if (!condition || condition === 'needs_help') return null
  return (
    <div className="mt-4 rounded-2xl bg-surface-100 p-4 text-surface-900">
      <p className="m-0 text-base font-bold leading-snug">{t('feed.account.title')}</p>
      <AccountChoices condition={condition} />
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
  return isOnline ? null : 'feed.composer.offline'
}

/** The tapped picture is a post by itself. The server wants at least three letters. */
function bodyFor(typed: string, condition: string): string {
  const words = typed.trim()
  if (words.length >= 3) return words
  return words ? `${condition}. ${words}` : condition
}

/** An unfinished post keeps its own town; a new one starts in the town on screen. */
function draftToStart(townId: string, startWith: SituationCondition | ''): ComposerDraft {
  const saved = loadDraft()
  const start: ComposerDraft =
    saved?.condition || saved?.body ? saved : { townId, barangayLabel: '', condition: '', body: '' }
  return startWith ? { ...start, townId, condition: startWith } : start
}

export function Composer({
  isAvailable,
  isOnline,
  townId,
  startWith,
  canSaySafe,
  needsAccount,
  onPosted,
  onClose,
}: {
  isAvailable: boolean
  isOnline: boolean
  townId: string
  /** What was already tapped on the bar or under a neighbor's post. */
  startWith: SituationCondition | ''
  /** Nobody can vouch for a whole area while an official alert is on, here or next door. */
  canSaySafe: boolean
  needsAccount: boolean
  onPosted: () => void
  onClose: () => void
}) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState(() => draftToStart(townId, startWith))
  const [isPosting, setIsPosting] = useState(false)
  const [failure, setFailure] = useState<Failure>(null)
  const options = CONDITION_ORDER.filter((condition) => canSaySafe || condition !== 'safe')
  const condition = options.find((option) => option === draft.condition) ?? ''
  const missing = nextStep({ ...draft, condition }, isOnline, isAvailable)

  useEffect(() => {
    saveDraft(draft)
  }, [draft])

  function change(part: Partial<ComposerDraft>): void {
    if (part.townId !== undefined) setFailure(null)
    setDraft((current) => ({ ...current, ...part }))
  }

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (missing) {
      pointToMissing(missing)
      return
    }
    if (isPosting || !condition) return
    setIsPosting(true)
    setFailure(null)
    const barangayLabel = draft.barangayLabel.trim()
    try {
      await createSituationUpdate({
        municipalityId: draft.townId,
        municipalityLabel: MUNICIPALITY_LABELS[draft.townId] ?? draft.townId,
        ...(barangayLabel ? { barangayLabel } : {}),
        hazardType: CONDITIONS[condition].hazardType,
        condition,
        body: bodyFor(draft.body, t(CONDITIONS[condition].labelKey)),
      })
      setDraft({ townId: draft.townId, barangayLabel: '', condition: '', body: '' })
      setIsPosting(false)
      onPosted()
    } catch (err: unknown) {
      console.error('Failed to post situation update', err)
      setIsPosting(false)
      setFailure(stopFrom(err) ?? 'failed')
    }
  }

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(event)
      }}
      className="bg-white p-4"
    >
      <Title onClose={onClose} />

      <WhatItIsLike
        condition={condition}
        options={options}
        onChoose={(next) => {
          change({ condition: next })
        }}
      />

      {/* One question at a time: the rest follows the first tap. */}
      {needsAccount ? <AccountFirst condition={condition} /> : null}
      {!needsAccount && (condition || draft.body) ? (
        <>
          <PlaceAndWords draft={draft} onChange={change} />
          <p className="m-0 mt-3 text-sm leading-snug text-surface-700">
            {t('feed.composer.public')}
          </p>
          <PostButton missing={missing} failure={failure} isPosting={isPosting} />
        </>
      ) : null}
    </form>
  )
}
