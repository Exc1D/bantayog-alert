import { useState } from 'react'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'
import { PhoneField, readSavedPhone, savePhone, toCallablePhone } from './PhoneField.js'
import { PlacePicker, usePlace } from './PlacePicker.js'
import { toReportPlace, whatPlaceNeeds, type PlaceAnswer } from './place.js'
import { BottomBar, ReportHeader, ReportScreen } from './ReportHeader.js'
import type { Step2Data } from './useReportWizard.js'

/** The one thing still missing, so the person is told one step at a time. */
function nextStep(answer: PlaceAnswer, phone: string): MessageKey | null {
  if (!answer.choice) return 'place.missingChoice'
  const placeNeeds = whatPlaceNeeds(answer)
  if (placeNeeds) return placeNeeds
  if (!phone.trim()) return 'contact.missingPhone'
  return toCallablePhone(phone) ? null : 'contact.badPhone'
}

export function WhereStep({
  initial,
  onNext,
  onBack,
}: {
  initial?: Step2Data
  onNext: (data: Step2Data) => void
  onBack: () => void
}) {
  const { t } = useLanguage()
  const place = usePlace(initial)
  const [phone, setPhone] = useState(() => initial?.reporterMsisdn ?? readSavedPhone())
  const missing = nextStep(place.answer, phone)

  function goOn(): void {
    const where = toReportPlace(place.answer)
    const reporterMsisdn = toCallablePhone(phone)
    if (!where || !reporterMsisdn) return
    savePhone(phone)
    onNext({ ...where, reporterMsisdn })
  }

  return (
    <ReportScreen>
      <ReportHeader title={t('step2.title')} step={2} onBack={onBack} />
      <div className="grid grid-cols-1 gap-8 px-4 pb-8 pt-5">
        <PlacePicker place={place} />
        <PhoneField value={phone} onChange={setPhone} />
      </div>
      <BottomBar hint={missing ? t(missing) : null}>
        <button
          type="button"
          onClick={goOn}
          disabled={missing !== null}
          className="btn btn--primary btn--full"
        >
          {t('common.continue')}
        </button>
      </BottomBar>
    </ReportScreen>
  )
}
