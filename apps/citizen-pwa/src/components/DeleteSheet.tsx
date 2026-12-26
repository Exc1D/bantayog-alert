import { useLanguage } from '../hooks/useLanguage.js'
import type { useWithdrawReport } from '../hooks/useWithdrawReport.js'
import { getHazardTypePresentation } from '../utils/status-registry.js'
import { Sheet } from './Sheet.js'

/** "Are you sure?" before a report is withdrawn. Shown while a report is being asked about. */
export function DeleteSheet({ withdrawal }: { withdrawal: ReturnType<typeof useWithdrawReport> }) {
  const { asking, cancel, confirm } = withdrawal
  const { t } = useLanguage()
  if (!asking) return null
  return (
    <Sheet title={t('withdraw.title')} closeLabel={t('withdraw.close')} isUrgent onClose={cancel}>
      <p className="m-0 mt-2 text-[0.9375rem] leading-snug text-surface-900">
        {t('withdraw.body')}
      </p>
      <p className="m-0 mt-4 rounded-2xl bg-surface-100 px-4 py-3 text-base font-bold text-surface-900">
        {t(getHazardTypePresentation(asking.reportType).labelKey)}
        <span className="block text-sm font-normal">{asking.publicRef}</span>
      </p>
      <button
        type="button"
        onClick={() => {
          void confirm()
        }}
        className="btn btn--red btn--full mt-5"
      >
        {t('withdraw.confirm')}
      </button>
      <button type="button" onClick={cancel} className="btn btn--secondary btn--full mt-3">
        {t('withdraw.keep')}
      </button>
    </Sheet>
  )
}
