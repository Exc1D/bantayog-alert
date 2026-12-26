import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'
import { PhoneField, toCallablePhone, usePhone, whatPhoneNeeds } from './PhoneField.js'
import { PlacePicker, usePlace } from './PlacePicker.js'
import { toReportPlace, whatPlaceNeeds, type PlaceAnswer } from './place.js'
import { BottomBar, ReportHeader, ReportScreen } from './ReportHeader.js'
import type { Step2Data } from './useReportWizard.js'

/** The one thing still missing, so the person is told one step at a time. */
function nextStep(answer: PlaceAnswer, phone: string): MessageKey | null {
  return whatPlaceNeeds(answer) ?? whatPhoneNeeds(phone)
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
  const [phone, setPhone] = usePhone(initial?.reporterMsisdn)
  const missing = nextStep(place.answer, phone)

  function goOn(): void {
    const where = toReportPlace(place.answer)
    const reporterMsisdn = toCallablePhone(phone)
    if (!where || !reporterMsisdn) return
    onNext({ ...where, reporterMsisdn })
  }

  return (
    <ReportScreen>
      <ReportHeader title={t('step2.title')} step={2} onBack={onBack} />
      <div className="grid grid-cols-1 gap-8 px-4 pb-8 pt-5">
        <PlacePicker place={place} />
        <PhoneField value={phone} onChange={setPhone} />
      </div>
      <BottomBar missing={missing} label={t('common.continue')} onGo={goOn} />
    </ReportScreen>
  )
}
