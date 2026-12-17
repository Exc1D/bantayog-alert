import { useState } from 'react'
import { ArrowLeft, ChevronDown } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMyActiveReports } from '../../hooks/useMyActiveReports.js'
import { useReportHistory } from '../../hooks/useReportHistory.js'
import { LIFE_THREAT_LINE, WHILE_YOU_WAIT } from '../../content/while-you-wait.js'
import {
  getHazardTypePresentation,
  getOperationalStagePresentation,
} from '../../utils/status-registry.js'
import { buildTrackingTimeline, type TrackingStageId } from '../../utils/tracking-timeline.js'
import { useLanguage } from '../../hooks/useLanguage.js'

// Safety advice stays until the danger is over or the reporter withdrew. A
// merged or rejected report can still describe a live hazard, so keep it there.
const ADVICE_ENDS = new Set(['resolved', 'closed', 'cancelled', 'cancelled_false_report'])

const EVENT_DATE = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function StageStateLabel({ state }: { state: 'reached' | 'current' | 'upcoming' }) {
  const { t } = useLanguage()
  if (state === 'current') {
    return <span className="font-bold text-surface-900">{t('track.stateCurrent')}</span>
  }
  if (state === 'reached') {
    return <span className="font-semibold text-success-700">{t('track.stateReached')}</span>
  }
  return <span className="text-surface-500">{t('track.stateUpcoming')}</span>
}

export function ResponseThread() {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const { id = '' } = useParams()
  const { reports, loading, error, retry } = useMyActiveReports()
  const [expandedStage, setExpandedStage] = useState<TrackingStageId | null>(null)
  const report = reports.find((candidate) => candidate.id === id || candidate.publicRef === id)
  const history = useReportHistory(report?.publicRef, report?.status)

  const goBack = () => {
    if (window.history.length > 1) {
      void navigate(-1)
      return
    }
    void navigate('/')
  }

  if (loading) {
    return (
      <main lang={language} className="min-h-[100dvh] bg-surface-50 px-5 py-8 text-surface-900">
        <p role="status" className="mx-auto max-w-lg text-sm text-surface-600">
          {t('track.loading')}
        </p>
      </main>
    )
  }

  if (error && !report) {
    return (
      <main lang={language} className="min-h-[100dvh] bg-surface-50 px-5 py-8 text-surface-900">
        <div className="mx-auto max-w-lg">
          <p role="alert" className="text-sm text-danger-700">
            {t('reports.loadError')}
          </p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 min-h-11 rounded-lg bg-brand-600 px-4 text-sm font-bold text-white"
          >
            {t('common.tryAgain')}
          </button>
        </div>
      </main>
    )
  }

  if (!report) {
    return (
      <main lang={language} className="min-h-[100dvh] bg-surface-50 px-5 py-8 text-surface-900">
        <div className="mx-auto max-w-lg">
          <button
            type="button"
            onClick={goBack}
            className="flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-700"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            {t('common.back')}
          </button>
          <h1 className="mt-8 text-xl font-bold">{t('track.notFound')}</h1>
          <p className="mt-2 text-sm text-surface-600">{t('track.notFoundBody')}</p>
        </div>
      </main>
    )
  }

  const timeline = buildTrackingTimeline(report, history)
  const isStillActive = !ADVICE_ENDS.has(report.status)
  const hazard = getHazardTypePresentation(report.reportType)
  const currentStage = getOperationalStagePresentation(timeline.currentStage)

  return (
    <main lang={language} className="min-h-[100dvh] bg-surface-50 text-surface-900">
      <header className="sticky top-0 z-10 border-b border-surface-200 bg-surface-50/95 px-5 pb-4 pt-3 backdrop-blur">
        <div className="mx-auto max-w-lg">
          <button
            type="button"
            onClick={goBack}
            className="flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-700"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            {t('common.back')}
          </button>
          <div className="mt-2 flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-surface-500">
                {t('track.hazardReport', { hazard: t(hazard.labelKey) })}
              </p>
              <h1 className="mt-1 text-xl font-extrabold">{t('track.title')}</h1>
              <p className="mt-1 font-mono text-sm font-bold text-surface-700">
                {report.publicRef}
              </p>
            </div>
            <div
              className="flex max-w-40 items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-bold shadow-sm"
              style={{ color: currentStage.colorToken }}
            >
              <currentStage.icon size={16} aria-hidden="true" />
              <span>{t(currentStage.labelKey)}</span>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-lg px-5 pb-12 pt-6">
        <section className="rounded-2xl border border-brand-200 bg-brand-50 p-5">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-brand-700">
            {t(timeline.fineStatus)}
          </p>
          <h2 className="mt-2 text-2xl font-extrabold leading-tight">{t(timeline.headline)}</h2>
          <p className="mt-2 text-sm leading-relaxed text-surface-700">{t(timeline.explanation)}</p>
          <p className="mt-3 text-sm font-semibold text-surface-800">{t(timeline.nextStep)}</p>
        </section>

        {isStillActive ? (
          <section
            aria-labelledby="while-you-wait-heading"
            className="mt-6 rounded-2xl border-2 border-warning-400 bg-white p-5"
          >
            <h2 id="while-you-wait-heading" className="text-lg font-extrabold">
              {t('track.whileYouWait')}
            </h2>
            <p className="mt-2 text-sm font-bold text-danger-600">{t(LIFE_THREAT_LINE)}</p>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-surface-800">
              {WHILE_YOU_WAIT[report.reportType].map((tip) => (
                <li key={tip}>{t(tip)}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="response-progress-heading" className="mt-8">
          <h2 id="response-progress-heading" className="text-lg font-extrabold">
            {t('track.progress')}
          </h2>
          <div className="mt-4 space-y-3">
            {timeline.stages.map((stage) => {
              const presentation = getOperationalStagePresentation(stage.id)
              const isExpanded = expandedStage === stage.id
              return (
                <div key={stage.id} className="rounded-xl border border-surface-200 bg-white">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => {
                      setExpandedStage(isExpanded ? null : stage.id)
                    }}
                    className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-100"
                      style={{ color: presentation.colorToken }}
                    >
                      <presentation.icon size={20} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-surface-900">
                        {t(presentation.labelKey)}
                      </span>
                      <span className="mt-0.5 block text-xs">
                        <StageStateLabel state={stage.state} />
                      </span>
                    </span>
                    <ChevronDown
                      size={18}
                      aria-hidden="true"
                      className={`text-surface-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isExpanded ? (
                    <p className="border-t border-surface-200 px-4 py-3 text-sm text-surface-600">
                      {t(
                        stage.detail ??
                          (stage.state === 'reached'
                            ? 'track.stageReachedDetail'
                            : 'track.stageNoDetail'),
                      )}
                    </p>
                  ) : null}
                </div>
              )
            })}
          </div>
        </section>

        <section aria-labelledby="response-history-heading" className="mt-8">
          <h2 id="response-history-heading" className="text-lg font-extrabold">
            {t('track.dated')}
          </h2>
          <ol className="mt-4 border-l-2 border-surface-200 pl-5">
            {timeline.events.map((event) => (
              <li key={`${event.title}-${String(event.at)}`} className="relative pb-6 last:pb-0">
                <span className="absolute -left-[1.7rem] top-1.5 h-3 w-3 rounded-full border-2 border-surface-50 bg-brand-600" />
                <time
                  dateTime={new Date(event.at).toISOString()}
                  className="text-xs text-surface-500"
                >
                  {EVENT_DATE.format(new Date(event.at))}
                </time>
                <h3 className="mt-1 text-sm font-bold">{t(event.title)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-surface-600">{t(event.detail)}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  )
}
