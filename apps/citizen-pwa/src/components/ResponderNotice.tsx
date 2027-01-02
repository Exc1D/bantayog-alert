import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFocusTrap } from '../hooks/useFocusTrap.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { markSeen, officeWordsId, readSeen } from '../lib/notice-seen.js'
import { getHazardTypePresentation } from '../utils/status-registry.js'
import type { MessageKey } from '../utils/translations.js'
import { isCounted, openQuestion, saidDanger, type TalkMessage } from '@bantayog/shared-validators'
import { useReportHistory } from '../hooks/useReportHistory.js'
import { useWriteToOffice } from '../hooks/useWriteToOffice.js'
import { isWordMissing, lastOfOffice } from '../lib/report-talk.js'
import { ErrorNote } from './ErrorNote.js'
import {
  AnswerCard,
  answersTo,
  DangerCard,
  english,
  MissingWords,
  useWordsOf,
} from './ResponseThread/answers.js'
import { Bantay } from '@bantayog/shared-ui/bantay'
import type { MyReport } from './MapTab/types.js'

const ON_THE_WAY: ReadonlySet<string> = new Set(['assigned', 'acknowledged', 'en_route'])

function changedAt(report: MyReport): number {
  return report.lastStatusAt ?? report.submittedAt
}

interface News {
  id: string
  at: number
  report: MyReport
  title: MessageKey
}

/** The office asking something comes first: somebody may depend on the answer. */
function newsOf(reports: MyReport[], seen: string[]): News | undefined {
  const isNew = ({ id }: News) => !seen.includes(id)
  const byTime = (a: News, b: News) => b.at - a.at
  const wrote = reports.flatMap((report): News[] =>
    report.officeWroteAt
      ? [
          {
            ...{ id: officeWordsId(report), at: report.officeWroteAt, report },
            title: 'notice.officeTitle',
          },
        ]
      : [],
  )
  const onTheWay = reports
    .filter(({ status }) => ON_THE_WAY.has(status))
    .map(
      (report): News => ({
        ...{ id: report.publicRef, at: changedAt(report), report },
        title: 'notice.respondersTitle',
      }),
    )
  return wrote.filter(isNew).sort(byTime)[0] ?? onTheWay.filter(isNew).sort(byTime)[0]
}

function AnswerSent({ talk }: { talk: TalkMessage[] }) {
  const { t } = useLanguage()
  const mine = talk.filter(({ from }) => from === 'citizen').pop()
  return (
    <p role="status" className="m-0 text-base font-bold leading-snug">
      {t(mine && isCounted(talk, mine) ? 'talk.counted' : 'talk.sentNotRead')}
    </p>
  )
}

/** The words of the office themselves, answered with one tap on any tab. */
function OfficeWords({ report }: { report: MyReport }) {
  const wordsOf = useWordsOf()
  const story = useReportHistory(report.publicRef, report.status, report.talkAt)
  const { isSending, problem, write } = useWriteToOffice(report.publicRef, story)
  const message = lastOfOffice(story.talk)
  if (!message || isWordMissing(report, story.talk)) {
    return <MissingWords isTall hasFailed={story.hasFailed} onRetry={story.retry} />
  }
  if (saidDanger(story.talk)) return <DangerCard />
  const question = openQuestion(story.talk)
  if (!question && message.kind !== 'tell') return <AnswerSent talk={story.talk} />
  const shown = question ?? message
  return (
    <div className="grid gap-3">
      <AnswerCard
        key={shown.id}
        question={wordsOf(shown)}
        answers={answersTo(shown)}
        isSending={isSending}
        onAnswer={(key) =>
          void write({ words: english(key), ...(question && { answers: question.id }) })
        }
      />
      {problem ? <ErrorNote message={problem} /> : null}
    </div>
  )
}

function bodyOf(
  { report, title }: News,
  hazard: string,
  t: ReturnType<typeof useLanguage>['t'],
): string {
  if (title === 'notice.officeTitle') return t('notice.officeBody', { hazard })
  return report.municipalityLabel
    ? t('notice.assignedIn', { hazard, place: report.municipalityLabel })
    : t('notice.assigned', { hazard })
}

/** What the reporter is waiting for, once each, on whatever tab they are on. */
export function ResponderNotice({ reports }: { reports: MyReport[] }) {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const cardRef = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(readSeen)
  const news = newsOf(reports, seen)
  const newsId = news?.id
  useFocusTrap(cardRef, newsId !== undefined)
  useEffect(() => {
    if (newsId === undefined) return
    const closeOnEscape = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') setSeen(markSeen(newsId))
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [newsId])
  if (!news) return null
  const { id, report, title } = news
  const isFromOffice = title === 'notice.officeTitle'

  const close = (): void => {
    setSeen(markSeen(id))
  }
  const hazard = t(getHazardTypePresentation(report.reportType).labelKey)
  return (
    <div className="fixed inset-0 z-[10000] flex overflow-y-auto bg-surface-900/60 p-4">
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="responder-notice-title"
        lang={language}
        className="m-auto w-full max-w-sm rounded-[26px] bg-white p-5 text-center text-surface-900"
      >
        <Bantay
          mood="alert"
          className="mx-auto block h-[96px] w-auto large:hidden [@media(max-height:480px)]:hidden"
        />
        <h2
          id="responder-notice-title"
          className="m-0 mt-2 font-display text-[1.6875rem] font-extrabold leading-tight"
        >
          {t(title)}
        </h2>
        <p className="m-0 mb-4 mt-1 text-base leading-snug">{bodyOf(news, hazard, t)}</p>
        {isFromOffice ? <OfficeWords key={id} report={report} /> : null}
        <button
          type="button"
          className={`btn btn--full mt-4 ${isFromOffice ? 'btn--secondary' : 'btn--primary'}`}
          onClick={() => {
            // The words of the office count as seen once they are on the screen.
            if (!isFromOffice) close()
            void navigate(`/track/${encodeURIComponent(report.publicRef)}`)
          }}
        >
          {t('common.viewReport')}
        </button>
        <button
          type="button"
          onClick={close}
          className="mt-1 min-h-11 w-full border-0 bg-transparent text-base font-bold text-surface-900"
        >
          {t('common.close')}
        </button>
      </div>
    </div>
  )
}
