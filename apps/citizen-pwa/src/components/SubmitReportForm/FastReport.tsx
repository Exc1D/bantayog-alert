import { useState } from 'react'
import { ChevronDown, Phone } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useRememberedAnswers } from '../../lib/visit-store.js'
import type { RescueDetails } from '../../services/rescue-details.js'
import { FIELD_CLASS } from '../field-class.js'
import { ErrorNote } from '../ErrorNote.js'
import { ConsentCheck } from './ConsentCheck.js'
import { buildFastReport, whatFastReportNeeds } from './fast-report.js'
import { PhoneField, usePhone } from './PhoneField.js'
import { PlacePicker, usePlace } from './PlacePicker.js'
import { BottomBar, Choice, QUESTION_CLASS, ReportHeader, ReportScreen } from './ReportHeader.js'
import { RescueDetailsFields } from './RescueDetailsFields.js'
import type { FastReportPreset } from './useReportScreens.js'
import type { Step1Data, Step2Data } from './useReportWizard.js'

const CAUSES = [
  { type: 'flood', labelKey: 'hazard.flood' },
  { type: 'fire', labelKey: 'hazard.fire' },
  { type: 'landslide', labelKey: 'hazard.landslide' },
  { type: 'accident', labelKey: 'hazard.accident' },
  { type: 'structural', labelKey: 'hazard.structural' },
  { type: 'typhoon', labelKey: 'hazard.typhoon' },
] as const

/**
 * One screen for "someone is trapped or hurt right now". With location on and
 * a remembered number it is consent + send. Calling 911 comes first: Bantayog
 * is a report to MDRRMO staff, not a guaranteed rescue.
 */
export function FastReport({
  preset,
  onBack,
  onSubmit,
  isSubmitting,
  hasError,
}: {
  preset: FastReportPreset
  onBack: () => void
  onSubmit: (step1: Step1Data, step2: Step2Data) => void
  isSubmitting: boolean
  hasError: boolean
}) {
  const { t } = useLanguage()
  const place = usePlace()
  const [phone, setPhone] = usePhone()
  const [said, setSaid] = useRememberedAnswers<Said>(`fast.${preset}`, {
    trapped: preset === 'trapped',
    injured: preset === 'injured',
    rescue: {},
    reportType: '',
    notes: '',
  })
  const [hasConsent, setHasConsent] = useState(false)

  const answers = { ...said, phone, place: place.answer }
  const missing = whatFastReportNeeds(answers) ?? (hasConsent ? null : 'consent.missing')

  function send(): void {
    const report = buildFastReport(answers)
    if (!report) return
    onSubmit(report.step1, report.step2)
  }

  return (
    <ReportScreen>
      {/* Leaving mid-save would drop the answers and hide a failed save. */}
      <ReportHeader title={t('fast.title')} onBack={onBack} isBackDisabled={isSubmitting} />
      <div className="grid grid-cols-1 gap-8 px-4 pb-8 pt-5">
        <section aria-label={t('fast.callAria')} className="text-surface-900">
          <a href="tel:911" className="btn btn--red btn--full min-h-16 text-xl no-underline">
            <Phone size={24} aria-hidden="true" />
            {t('fast.call911')}
          </a>
          <p className="m-0 mt-2 text-sm leading-snug">
            <strong>{t('fast.callLead')}</strong> {t('fast.callBody')}
          </p>
        </section>

        <fieldset id="ask-people" className="m-0 min-w-0 border-0 p-0">
          <legend className={QUESTION_CLASS}>{t('fast.who')}</legend>
          <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
            <Choice
              isRed
              isChosen={said.trapped}
              onClick={() => {
                setSaid({ trapped: !said.trapped })
              }}
            >
              {t('fast.trapped')}
            </Choice>
            <Choice
              isRed
              isChosen={said.injured}
              onClick={() => {
                setSaid({ injured: !said.injured })
              }}
            >
              {t('fast.injured')}
            </Choice>
          </div>
        </fieldset>

        <section aria-labelledby="fast-where">
          <h2 id="fast-where" className={`mb-3 ${QUESTION_CLASS}`}>
            {t('fast.where')}
          </h2>
          <PlacePicker place={place} />
        </section>

        <PhoneField value={phone} onChange={setPhone} />
        <MoreForRescuers value={said} onChange={setSaid} />
        <ConsentCheck textKey="fast.consent" isChecked={hasConsent} onChange={setHasConsent} />
      </div>

      <BottomBar
        missing={missing}
        label={isSubmitting ? t('common.sending') : t('fast.send')}
        onGo={send}
        isRed
        isBusy={isSubmitting}
        beside={
          <a
            href="tel:911"
            aria-label={t('fast.call911')}
            className="btn shrink-0 border-2 border-solid border-danger-600 bg-white text-danger-600 no-underline"
          >
            <Phone size={20} aria-hidden="true" />
            911
          </a>
        }
      >
        {hasError ? <ErrorNote message="report.saveFailed" /> : null}
      </BottomBar>
    </ReportScreen>
  )
}

interface Said extends MoreAnswers {
  trapped: boolean
  injured: boolean
}

interface MoreAnswers {
  rescue: RescueDetails
  reportType: string
  notes: string
}

/** Everything that helps rescuers but must not slow anyone down. */
function MoreForRescuers({
  value,
  onChange,
}: {
  value: MoreAnswers
  onChange: (part: Partial<MoreAnswers>) => void
}) {
  const { t } = useLanguage()
  return (
    <details className="group rounded-3xl bg-[#FFE9E3] text-surface-900">
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span>
          <span className={`block ${QUESTION_CLASS}`}>{t('fast.more')}</span>
          <span className="block text-sm leading-snug">{t('fast.moreHint')}</span>
        </span>
        <ChevronDown
          size={26}
          aria-hidden="true"
          className="shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="grid grid-cols-1 gap-5 px-4 pb-4 pt-1">
        <RescueDetailsFields
          value={value.rescue}
          onChange={(rescue) => {
            onChange({ rescue })
          }}
        />
        <div>
          <p className="m-0 text-base font-bold">{t('fast.cause')}</p>
          <div className="mt-2 flex flex-wrap gap-2 [&_[aria-pressed=false]]:bg-white">
            {CAUSES.map(({ type, labelKey }) => (
              <Choice
                key={type}
                isChosen={value.reportType === type}
                onClick={() => {
                  onChange({ reportType: value.reportType === type ? '' : type })
                }}
              >
                {t(labelKey)}
              </Choice>
            ))}
          </div>
        </div>
        <label className="block text-base font-bold">
          {t('fast.notes')}
          <textarea
            value={value.notes}
            onChange={(event) => {
              onChange({ notes: event.target.value })
            }}
            placeholder={t('fast.notesPlaceholder')}
            rows={3}
            maxLength={500}
            className={`${FIELD_CLASS} resize-none py-3 leading-relaxed`}
          />
        </label>
      </div>
    </details>
  )
}
