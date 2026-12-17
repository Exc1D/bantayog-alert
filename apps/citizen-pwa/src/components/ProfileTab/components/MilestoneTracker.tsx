import { TrendingUp, CheckCircle } from 'lucide-react'
import type { MyReport } from '../../MapTab/types.js'
import { useLanguage } from '../../../hooks/useLanguage.js'
import type { MessageKey } from '../../../utils/translations.js'

interface MilestoneTrackerProps {
  reports: MyReport[]
}

function impactGuidance(counts: {
  sent: number
  review: number
  verified: number
  resolved: number
}): MessageKey {
  if (counts.resolved > 0) return 'profile.impact.guideResolved'
  if (counts.verified > 0) return 'profile.impact.guideVerified'
  if (counts.review > 0) return 'profile.impact.guideReview'
  return 'profile.impact.guideSent'
}

export function MilestoneTracker({ reports }: MilestoneTrackerProps) {
  const { t } = useLanguage()
  const counts = {
    sent: reports.length,
    review: reports.filter((r) => r.status === 'awaiting_verify').length,
    verified: reports.filter((r) => r.status === 'verified').length,
    resolved: reports.filter((r) => r.status === 'resolved' || r.status === 'closed').length,
  }

  const data: { labelKey: MessageKey; count: number }[] = [
    { labelKey: 'profile.impact.sent', count: counts.sent },
    { labelKey: 'profile.impact.review', count: counts.review },
    { labelKey: 'profile.impact.verified', count: counts.verified },
    { labelKey: 'profile.impact.resolved', count: counts.resolved },
  ]
  const activeSignals = data.filter((m) => m.count > 0).length
  const guidance = t(impactGuidance(counts))

  return (
    <div className="bg-white rounded-xl border border-surface-200 p-4 mx-4 mt-4">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <TrendingUp size={16} className="text-brand-500" />
          <h2 className="text-sm font-semibold text-surface-700">{t('profile.impact.title')}</h2>
        </div>
        <span className="text-[10px] font-bold text-brand-600 bg-brand-50 border border-brand-200 px-2 py-1 rounded-full">
          {t('profile.impact.signals', { count: activeSignals })}
        </span>
      </div>
      <div className="flex gap-2">
        {data.map((m, i) => {
          const isActive = m.count > 0
          const isLast = i === data.length - 1
          return (
            <div key={m.labelKey} className="flex-1 flex items-center gap-2">
              <div className="flex-1">
                <div
                  className={`h-2 rounded-full transition-colors ${isActive ? 'bg-brand-500' : 'bg-surface-200'}`}
                />
                <p
                  className={`text-[10px] mt-1.5 text-center font-medium ${isActive ? 'text-surface-700' : 'text-surface-400'}`}
                >
                  {t(m.labelKey)}
                </p>
                {isActive && (
                  <p className="text-[10px] text-center text-brand-500 font-semibold">{m.count}</p>
                )}
              </div>
              {!isLast && (
                <div className={`w-3 h-px ${isActive ? 'bg-brand-500' : 'bg-surface-200'}`} />
              )}
            </div>
          )
        })}
      </div>
      <div className="mt-4 flex items-start gap-2 rounded-lg bg-surface-100 px-3 py-2">
        <CheckCircle size={14} className="text-brand-500 shrink-0 mt-0.5" />
        <p className="m-0 text-xs leading-relaxed text-surface-600">{guidance}</p>
      </div>
    </div>
  )
}
