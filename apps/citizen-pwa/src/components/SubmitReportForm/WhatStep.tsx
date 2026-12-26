import { useEffect, useState } from 'react'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { RescueDetails } from '../../services/rescue-details.js'
import { getHazardTypePresentation } from '../../utils/status-registry.js'
import type { MessageKey } from '../../utils/translations.js'
import { FIELD_CLASS } from '../field-class.js'
import { HAZARD_TILE_CLASS, HazardTile, REPORT_TYPES, type ReportType } from '../HazardTile.js'
import { PhotoField } from './PhotoField.js'
import { QUICK_WORDS, joinWords, splitWords } from './quick-words.js'
import { BottomBar, Choice, QUESTION_CLASS, ReportHeader, ReportScreen } from './ReportHeader.js'
import { RescueDetailsFields } from './RescueDetailsFields.js'
import type { FastReportPreset } from './useReportScreens.js'
import type { Step1Data } from './useReportWizard.js'

/** The one thing still missing, so the person is told one step at a time. */
function nextStep(data: Step1Data): MessageKey | null {
  if (!data.hasAnsweredPeople) return 'step1.missingPeople'
  if (!data.description) return 'step1.missingWords'
  return null
}

export function WhatStep({
  initial,
  onChange,
  onNext,
  onBack,
  onStartFastReport,
}: {
  initial: Step1Data
  /** Every change, so nothing typed is lost when the app closes. Absent while editing. */
  onChange?: (data: Step1Data) => void
  onNext: (data: Step1Data) => void
  onBack: () => void
  /** Absent while editing: the report is nearly sent. */
  onStartFastReport?: (preset: FastReportPreset) => void
}) {
  const { t } = useLanguage()
  // Arriving from Home with a type already tapped, nobody is asked again.
  const [isChoosingType, setIsChoosingType] = useState(!initial.reportType)
  const [answers, setAnswers] = useState(initial)
  const [words] = useState(() => splitWords(initial.description, initial.reportType, t))
  const [said, setSaid] = useState<readonly MessageKey[]>(words.said)
  const [typed, setTyped] = useState(words.typed)
  const data: Step1Data = {
    ...answers,
    description: joinWords(
      said.map((key) => t(key)),
      typed,
    ),
  }

  // The words change with the language too, so save what is on screen.
  const { description } = data
  useEffect(() => {
    onChange?.({ ...answers, description })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onChange is new on every render
  }, [answers, description])

  function change(part: Partial<Step1Data>): void {
    setAnswers((current) => ({ ...current, ...part }))
  }

  if (isChoosingType) {
    return (
      <ReportScreen>
        <ReportHeader title={t('step1.typeQuestion')} onBack={onBack} />
        <div className="grid grid-cols-1 gap-7 px-4 pb-10 pt-6">
          {onStartFastReport ? <FastReportEntry onStart={onStartFastReport} /> : null}
          <TypePicker
            onPick={(type) => {
              if (type !== answers.reportType) setSaid([])
              change({ reportType: type })
              setIsChoosingType(false)
            }}
          />
        </div>
      </ReportScreen>
    )
  }

  return (
    <ReportScreen>
      <ReportHeader title={t('step1.title')} step={1} onBack={onBack} />
      <div className="grid grid-cols-1 gap-7 px-4 pb-8 pt-5">
        <ChosenType
          type={answers.reportType}
          onChange={() => {
            setIsChoosingType(true)
          }}
        />
        <PeopleQuestion answers={answers} onChange={change} />
        <div id="ask-words">
          <label htmlFor="report-description" className={`block ${QUESTION_CLASS}`}>
            {t('step1.description')}
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            {QUICK_WORDS[answers.reportType as ReportType].map((key) => (
              <Choice
                key={key}
                isChosen={said.includes(key)}
                onClick={() => {
                  setSaid((current) =>
                    current.includes(key)
                      ? current.filter((other) => other !== key)
                      : [...current, key],
                  )
                }}
              >
                <WaterDepth of={key} />
                {t(key)}
              </Choice>
            ))}
          </div>
          <textarea
            id="report-description"
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value)
            }}
            placeholder={t('step1.descriptionPlaceholder')}
            // Room for the tapped words: together they stay under the server's 500.
            maxLength={350}
            rows={3}
            className={`${FIELD_CLASS} mt-3 resize-none py-3 leading-relaxed`}
          />
        </div>
        <PhotoField
          photo={answers.photoFile}
          onChange={(photoFile) => {
            change({ photoFile })
          }}
        />
      </div>
      <BottomBar
        missing={nextStep(data)}
        label={t('common.continue')}
        onGo={() => {
          onNext(data)
        }}
      />
    </ReportScreen>
  )
}

/** How high the water is on a person: quicker than reading, for those who can read it. */
const WATER_LEVELS: Partial<Record<MessageKey, number>> = {
  'say.flood.knee': 23,
  'say.flood.waist': 16,
  'say.flood.roof': 3,
}

function WaterDepth({ of: key }: { of: MessageKey }) {
  const top = WATER_LEVELS[key]
  if (top === undefined) return null
  return (
    <svg viewBox="0 0 24 32" aria-hidden="true" className="-ml-1 mr-2 inline-block h-8 w-6">
      <circle cx="12" cy="6" r="4" fill="currentColor" />
      <path
        d="M12 11 V20 M12 20 L8.5 30 M12 20 L15.5 30 M6.5 17 L12 12.5 L17.5 17"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect y={top} width="24" height={32 - top} rx="2" fill="#2F8FEA" opacity=".75" />
    </svg>
  )
}

/** Nothing is chosen for the person: "nobody is hurt" must be something they said. */
function PeopleQuestion({
  answers: { hasAnsweredPeople = false, peopleInjured, peopleTrapped, rescue = {} },
  onChange,
}: {
  answers: Step1Data
  onChange: (part: Partial<Step1Data>) => void
}) {
  const { t } = useLanguage()
  const isAnyone = peopleInjured || peopleTrapped

  function answer(next: { peopleInjured: boolean; peopleTrapped: boolean }): void {
    onChange({ ...next, hasAnsweredPeople: next.peopleInjured || next.peopleTrapped })
  }

  return (
    <fieldset id="ask-people" className="m-0 min-w-0 border-0 p-0">
      <legend className={QUESTION_CLASS}>{t('step1.people')}</legend>
      <div className="mt-3 grid grid-cols-1 gap-2 [&>button]:min-h-14 [&>button]:text-left">
        <Choice
          isChosen={hasAnsweredPeople && !isAnyone}
          onClick={() => {
            onChange({ peopleInjured: false, peopleTrapped: false, hasAnsweredPeople: true })
          }}
        >
          {t('step1.nobody')}
        </Choice>
        <Choice
          isRed
          isChosen={peopleInjured}
          onClick={() => {
            answer({ peopleInjured: !peopleInjured, peopleTrapped })
          }}
        >
          {t('fast.injured')}
        </Choice>
        <Choice
          isRed
          isChosen={peopleTrapped}
          onClick={() => {
            answer({ peopleInjured, peopleTrapped: !peopleTrapped })
          }}
        >
          {t('fast.trapped')}
        </Choice>
      </div>
      {isAnyone ? (
        <div className="mt-4 rounded-3xl bg-[#FFE9E3] p-4">
          <RescueDetailsFields
            value={rescue}
            onChange={(next: RescueDetails) => {
              onChange({ rescue: next })
            }}
          />
        </div>
      ) : null}
    </fieldset>
  )
}

function TypePicker({ onPick }: { onPick: (type: ReportType) => void }) {
  return (
    <ul className="m-0 grid list-none grid-cols-4 gap-x-2 gap-y-5 p-0">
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
        {t('common.change')}
      </button>
    </div>
  )
}

// First thing on the report screen: a person in danger should not have to
// pick a hazard, write a description and attach a photo before help is asked.
function FastReportEntry({ onStart }: { onStart: (preset: FastReportPreset) => void }) {
  const { t } = useLanguage()
  return (
    <section
      aria-labelledby="fast-report-entry-title"
      className="rounded-3xl bg-[#FFE9E3] p-4 text-surface-900"
    >
      <h2 id="fast-report-entry-title" className={QUESTION_CLASS}>
        {t('fast.entryTitle')}
      </h2>
      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3">
        {(['trapped', 'injured'] as const).map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => {
              onStart(preset)
            }}
            className="chunky min-h-14 rounded-2xl border-0 bg-danger-600 px-3 pb-2 pt-1 text-base font-bold leading-tight text-white"
          >
            {t(preset === 'trapped' ? 'fast.trapped' : 'fast.injured')}
          </button>
        ))}
      </div>
      <p className="m-0 mt-3 text-sm leading-snug">{t('fast.entryHint')}</p>
    </section>
  )
}
