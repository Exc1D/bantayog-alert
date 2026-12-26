import { useState } from 'react'
import { ChevronDown, Phone } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { RescueDetails } from '../../services/rescue-details.js'
import { FIELD_CLASS } from '../field-class.js'
import { ConsentCheck, SaveError } from './ConsentCheck.js'
import { buildFastReport, whatFastReportNeeds } from './fast-report.js'
import { PhoneField, readSavedPhone, savePhone } from './PhoneField.js'
import { PlacePicker, usePlace } from './PlacePicker.js'
import { BottomBar, Choice, QUESTION_CLASS, ReportHeader, ReportScreen } from './ReportHeader.js'
import { RescueDetailsFields } from './RescueDetailsFields.js'
import type { FastReportPreset, Step1Data, Step2Data } from './useReportWizard.js'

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
  const [trapped, setTrapped] = useState(preset === 'trapped')
  const [injured, setInjured] = useState(preset === 'injured')
  const [phone, setPhone] = useState(readSavedPhone)
  const [more, setMore] = useState<MoreAnswers>({ rescue: {}, reportType: '', notes: '' })
  const [hasConsent, setHasConsent] = useState(false)

  const answers = { trapped, injured, phone, place: place.answer, ...more }
  const missing = whatFastReportNeeds(answers) ?? (hasConsent ? null : 'consent.missing')

  function send(): void {
    const report = buildFastReport(answers)
    if (!report) return
    savePhone(phone)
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

        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className={QUESTION_CLASS}>{t('fast.who')}</legend>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Choice
              isRed
              isChosen={trapped}
              onClick={() => {
                setTrapped((isOn) => !isOn)
              }}
            >
              {t('fast.trapped')}
            </Choice>
            <Choice
              isRed
              isChosen={injured}
              onClick={() => {
                setInjured((isOn) => !isOn)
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
        <MoreForRescuers value={more} onChange={setMore} />
        <ConsentCheck textKey="fast.consent" isChecked={hasConsent} onChange={setHasConsent} />
      </div>

      <BottomBar hint={missing ? t(missing) : null}>
        {hasError ? <SaveError /> : null}
        <button
          type="button"
          onClick={send}
          disabled={missing !== null || isSubmitting}
          className="btn btn--red btn--full"
        >
          {isSubmitting ? t('common.sending') : t('fast.send')}
        </button>
      </BottomBar>
    </ReportScreen>
  )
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
  onChange: (value: MoreAnswers) => void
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
            onChange({ ...value, rescue })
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
                  onChange({ ...value, reportType: value.reportType === type ? '' : type })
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
              onChange({ ...value, notes: event.target.value })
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
