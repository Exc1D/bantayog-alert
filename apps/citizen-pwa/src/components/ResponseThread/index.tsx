import { skyForHour, type Sky } from '@bantayog/shared-ui/sky'
import { useEffect, type ReactNode } from 'react'
import { Check, Phone, WifiOff } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { LIFE_THREAT_LINE, WHILE_YOU_WAIT } from '../../content/while-you-wait.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useOnlineStatus } from '../../hooks/useOnlineStatus.js'
import { useMyActiveReports } from '../../hooks/useMyActiveReports.js'
import { markOfficeWordsSeen } from '../../lib/notice-seen.js'
import { useReportHistory, type LiveStory } from '../../hooks/useReportHistory.js'
import { canTalk, isWordMissing, solvedAnswer, isFinished } from '../../lib/report-talk.js'
import {
  getHazardTypePresentation,
  getOperationalStagePresentation,
} from '../../utils/status-registry.js'
import {
  buildTrackingTimeline,
  type TrackingNarrativeEvent,
  type TrackingStage,
  type TrackingTimeline,
} from '../../utils/tracking-timeline.js'
import type { MessageKey } from '../../utils/translations.js'
import { DeleteSheet } from '../DeleteSheet.js'
import { canWithdraw } from '../MapTab/withdrawable.js'
import { useWithdrawReport } from '../../hooks/useWithdrawReport.js'
import { BackButton } from '../BackButton.js'
import type { BantayMood } from '@bantayog/shared-ui/bantay'
import type { MyReport } from '../MapTab/types.js'
import { RingOffer } from '../RingOffer.js'
import { SceneHeader } from '../SceneHeader.js'
import { Talk } from './Talk.js'

// Safety advice stays until the danger is over or the reporter withdrew. A
// merged or rejected report can still describe a live hazard, so keep it there.
const ADVICE_ENDS = new Set(['resolved', 'closed', 'cancelled', 'cancelled_false_report'])

const EVENT_DATE = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

const TITLE_CLASS = 'm-0 font-display text-[1.375rem] font-extrabold leading-tight'

const STATE_LABELS: Record<TrackingStage['state'], MessageKey> = {
  reached: 'track.stateReached',
  current: 'track.stateCurrent',
  upcoming: 'track.stateUpcoming',
}

interface Header {
  sky: Sky
  mood: BantayMood
  title: MessageKey
  body: MessageKey[]
}

/** Bantay stays on duty until the person who reported says that the trouble is over. */
function headerFor(
  report: MyReport,
  { headline, explanation, nextStep }: TrackingTimeline,
  isSolved: boolean | undefined,
): Header {
  if (!isFinished(report)) {
    return { sky: 'active', mood: 'alert', title: headline, body: [explanation, nextStep] }
  }
  const sky = skyForHour(new Date().getHours())
  if (isSolved) return { sky, mood: 'happy', title: headline, body: [explanation, nextStep] }
  return isSolved === undefined
    ? { sky, mood: 'alert', title: 'talk.over', body: [] }
    : { sky, mood: 'alert', title: 'talk.overStill', body: ['talk.overStillBody'] }
}

/** Loading, not found and failed: a header that says which, and a way on. */
function PlainState({
  title,
  body,
  isLoading = false,
  children,
}: {
  title: string
  body?: string
  isLoading?: boolean
  children?: ReactNode
}) {
  const { language } = useLanguage()
  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-10">
        <SceneHeader
          title={title}
          sky="fog"
          mood={isLoading ? 'alert' : 'lost'}
          isCompact
          controls={<BackButton />}
        >
          {body ? <p className="mt-1">{body}</p> : null}
        </SceneHeader>
        <div className="px-4 pt-5">{children}</div>
      </div>
    </main>
  )
}

function CallForHelp() {
  const { t } = useLanguage()
  return (
    <div className="text-surface-900">
      <p className="m-0 text-base font-bold leading-snug">{t(LIFE_THREAT_LINE)}</p>
      <a href="tel:911" className="btn btn--red btn--full mt-3 min-h-14 no-underline">
        <Phone size={20} aria-hidden="true" />
        {t('fast.call911')}
      </a>
    </div>
  )
}

function WhileYouWait({ reportType }: { reportType: MyReport['reportType'] }) {
  const { t } = useLanguage()
  return (
    <section
      aria-labelledby="while-you-wait-heading"
      className="rounded-3xl bg-[#FFE9E3] p-5 text-surface-900"
    >
      <h2 id="while-you-wait-heading" className={TITLE_CLASS}>
        {t('track.whileYouWait')}
      </h2>
      <ul className="m-0 mt-3 list-disc space-y-2 pl-5 text-base leading-snug">
        {WHILE_YOU_WAIT[reportType].map((tip) => (
          <li key={tip}>{t(tip)}</li>
        ))}
      </ul>
    </section>
  )
}

const CLOCK = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' })

const STAGE_TILE: Record<TrackingStage['state'], string> = {
  upcoming: 'bg-surface-100 text-surface-500',
  current: 'bg-surface-900 text-white',
  reached: 'bg-brand-600 text-white',
}

/** Only the step it is at now needs more words: the rest is in the picture. */
function StageNote({
  stage: { id, state, detail },
  since,
  isNext,
}: {
  stage: TrackingStage
  since: number
  isNext: boolean
}) {
  const { t } = useLanguage()
  if (detail) {
    const isRepeat = t(detail) === t(getOperationalStagePresentation(id).labelKey)
    return (
      <span className="block text-sm leading-snug text-surface-700">
        {isRepeat ? '' : `${t(detail)}, `}
        {CLOCK.format(since)}
      </span>
    )
  }
  if (isNext) {
    return <span className="block text-sm text-surface-700">{t('track.stateNext')}</span>
  }
  return <span className="sr-only">{t(STATE_LABELS[state])}</span>
}

function Stage({
  stage,
  since,
  isNext,
  isLast,
}: {
  stage: TrackingStage
  since: number
  isNext: boolean
  isLast: boolean
}) {
  const { t } = useLanguage()
  const { icon: Icon, labelKey } = getOperationalStagePresentation(stage.id)
  const isUpcoming = stage.state === 'upcoming'
  return (
    <li
      aria-current={stage.state === 'current' ? 'step' : undefined}
      className="relative flex gap-3 pb-4 last:pb-0"
    >
      {!isLast ? (
        <span
          aria-hidden="true"
          className={`absolute bottom-0 left-[21px] top-11 w-1 ${
            stage.state === 'reached' ? 'bg-brand-600' : 'bg-surface-200'
          }`}
        />
      ) : null}
      <span
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
          STAGE_TILE[stage.state]
        }`}
      >
        {stage.state === 'reached' ? <Check size={22} strokeWidth={3} /> : <Icon size={22} />}
      </span>
      <span className="min-w-0 pt-0.5">
        <span
          className={`block text-base leading-tight ${isUpcoming ? 'font-semibold text-surface-700' : 'font-bold'}`}
        >
          {t(labelKey)}
        </span>
        <StageNote stage={stage} since={since} isNext={isNext} />
      </span>
    </li>
  )
}

function Progress({ stages, since }: { stages: TrackingStage[]; since: number }) {
  const { t } = useLanguage()
  return (
    <section aria-labelledby="response-progress-heading" className="text-surface-900">
      <h2 id="response-progress-heading" className={TITLE_CLASS}>
        {t('track.progress')}
      </h2>
      <ol className="m-0 mt-3 list-none p-0">
        {stages.map((stage, index) => (
          <Stage
            key={stage.id}
            stage={stage}
            since={since}
            isNext={stage.state === 'upcoming' && stages[index - 1]?.state !== 'upcoming'}
            isLast={index === stages.length - 1}
          />
        ))}
      </ol>
    </section>
  )
}

function DatedUpdates({ events }: { events: TrackingNarrativeEvent[] }) {
  const { t } = useLanguage()
  return (
    <section aria-labelledby="response-history-heading" className="text-surface-900">
      <h2 id="response-history-heading" className={TITLE_CLASS}>
        {t('track.dated')}
      </h2>
      <ol className="m-0 mt-2 list-none divide-y divide-surface-200 p-0">
        {events.map((event) => (
          <li key={`${event.title}-${String(event.at)}`} className="py-3">
            <time dateTime={new Date(event.at).toISOString()} className="text-sm text-surface-700">
              {EVENT_DATE.format(new Date(event.at))}
            </time>
            <h3 className="m-0 text-base font-bold leading-snug">{t(event.title)}</h3>
            <p className="m-0 text-[0.9375rem] leading-snug">{t(event.detail)}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function ResponseThread() {
  const { t } = useLanguage()
  const { id = '' } = useParams()
  const { reports, loading, error, retry } = useMyActiveReports()
  const report = reports.find((candidate) => candidate.id === id || candidate.publicRef === id)

  if (report) return <Followed report={report} />
  if (loading) return <PlainState title={t('track.loading')} isLoading />
  if (error) {
    return (
      <PlainState title={t('reports.loadError')}>
        <button type="button" onClick={retry} className="btn btn--primary btn--full">
          {t('common.tryAgain')}
        </button>
      </PlainState>
    )
  }
  return (
    <PlainState title={t('track.notFound')} body={t('track.notFoundBody')}>
      <Link to="/lookup" className="btn btn--primary btn--full no-underline">
        {t('profile.checkStatus')}
      </Link>
    </PlainState>
  )
}

/** An old status must not read as the news. */
function LastKnown({ at }: { at: number }) {
  const { t } = useLanguage()
  const { navigatorOnline } = useOnlineStatus()
  if (navigatorOnline) return null
  return (
    <p
      role="status"
      className="m-0 flex items-start justify-center gap-2 bg-[#FFC93C] px-4 py-2 text-[0.9375rem] font-bold leading-snug text-surface-900"
    >
      <WifiOff size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
      {t('track.offline', { time: EVENT_DATE.format(at) })}
    </p>
  )
}

/** Once the words are on the screen, no other screen has to say that there is a message. */
function useMarkRead(report: MyReport, { talk }: LiveStory) {
  const isMissing = isWordMissing(report, talk)
  useEffect(() => {
    if (!isMissing) markOfficeWordsSeen(report)
  }, [report, isMissing])
}

const isLifeInDanger = ({ severity, status }: MyReport) =>
  severity === 'high' && !ADVICE_ENDS.has(status)

/** What to do in danger, unless it is over. With a life in danger it comes before all else. */
function Help({ report }: { report: MyReport }) {
  if (ADVICE_ENDS.has(report.status)) return null
  return (
    <>
      <CallForHelp />
      {isLifeInDanger(report) ? <WhileYouWait reportType={report.reportType} /> : null}
    </>
  )
}

function CalmAdvice({ report }: { report: MyReport }) {
  if (ADVICE_ENDS.has(report.status) || isLifeInDanger(report)) return null
  return <WhileYouWait reportType={report.reportType} />
}

/**
 * What the office asks comes first. Else people come here to see how far it is. The
 * order hangs on what the phone knows at once, so nothing moves under a thumb later.
 */
function TalkAndProgress({
  report,
  story,
  stages,
}: {
  report: MyReport
  story: LiveStory
  stages: TrackingStage[]
}) {
  const talk = canTalk(report) ? (
    <Talk key={report.publicRef} report={report} story={story} />
  ) : null
  const isAsked =
    isFinished(report) ||
    report.officeWroteAt !== undefined ||
    report.status === 'cancelled_false_report'
  return (
    <>
      {isAsked ? talk : null}
      <Help report={report} />
      {isFinished(report) || !canTalk(report) ? null : (
        <RingOffer about="report" isQuiet={isLifeInDanger(report)} />
      )}
      <Progress stages={stages} since={report.lastStatusAt ?? report.submittedAt} />
      {isAsked ? null : talk}
      <CalmAdvice report={report} />
    </>
  )
}

function Followed({ report }: { report: MyReport }) {
  const { language, t } = useLanguage()
  const navigate = useNavigate()
  // Without a time the status is only our own first guess: not worth a server call.
  const story = useReportHistory(
    report.publicRef,
    report.lastStatusAt ? report.status : undefined,
    report.talkAt,
  )
  useMarkRead(report, story)
  const withdrawal = useWithdrawReport(() => {
    void navigate('/profile', { replace: true })
  })

  const timeline = buildTrackingTimeline(report, story.history)
  const isSolved = solvedAnswer(story.talk, report)?.isSolved
  const header = headerFor(report, timeline, isSolved)
  const hazard = t(getHazardTypePresentation(report.reportType).labelKey)

  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-12">
        <LastKnown at={report.lastStatusAt ?? report.submittedAt} />
        <SceneHeader
          title={t(header.title)}
          sky={header.sky}
          mood={header.mood}
          isCompact
          controls={<BackButton />}
        >
          <p className="pb-3 text-[0.9375rem] text-surface-700">
            {[
              t('track.hazardReport', { hazard }),
              report.municipalityLabel,
              EVENT_DATE.format(report.submittedAt),
            ]
              .filter(Boolean)
              .join(' · ')}
            <span className="block">
              {t('sent.reportNumber')}{' '}
              <span className="font-mono font-bold">{report.publicRef}</span>
            </span>
          </p>
          {header.body.map((line) => (
            <p key={line} className="mt-1.5 last:font-bold">
              {t(line)}
            </p>
          ))}
        </SceneHeader>
        <div className="grid grid-cols-1 gap-7 px-4 pt-5">
          <TalkAndProgress report={report} story={story} stages={timeline.stages} />
          <DatedUpdates events={timeline.events} />
          {canWithdraw(report) ? (
            <button
              type="button"
              onClick={() => {
                withdrawal.ask(report)
              }}
              className="min-h-11 w-full border-0 bg-transparent text-base font-bold text-danger-600"
            >
              {t('withdraw.confirm')}
            </button>
          ) : null}
        </div>
      </div>
      <DeleteSheet withdrawal={withdrawal} />
    </main>
  )
}
