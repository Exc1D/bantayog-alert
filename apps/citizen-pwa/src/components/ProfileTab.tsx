import { skyForHour } from '@bantayog/shared-ui/sky'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, KeyRound, LogOut, PawPrint, Settings, Share2, UserPlus } from 'lucide-react'
import { useHomeTown } from '../hooks/useHomeTown.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { useMyActiveReports } from '../hooks/useMyActiveReports.js'
import { useTownWatch } from '../hooks/useTownWatch.js'
import { useToast } from '../hooks/useToast.js'
import { compactTimeKey } from '../lib/time-ago.js'
import { getHazardTypePresentation, type StatusIcon } from '../utils/status-registry.js'
import type { MessageKey } from '../utils/translations.js'
import { Backpack } from './HomeTab/Backpack.js'
import { earnedGifts, nextGift } from './HomeTab/daily-questions.js'
import { useDailyQuestion } from './HomeTab/DailyQuestionCard.js'
import { GO_BAG_ITEMS, GO_BAG_SECTION_ID, useGoBag } from './HomeTab/go-bag.js'
import type { MyReport } from './MapTab/types.js'
import { useAccount } from './ProfileTab/useAccount.js'
import { ReportRow } from './ReportRow.js'
import { SceneHeader } from './SceneHeader.js'

const TITLE_CLASS = 'm-0 font-display text-[1.375rem] font-extrabold leading-tight text-surface-900'

function MyReports({
  reports: { reports, loading, error, retry },
}: {
  reports: ReturnType<typeof useMyActiveReports>
}) {
  const { t } = useLanguage()
  const detailFor = ({ municipalityLabel, reportType, submittedAt }: MyReport): string => {
    const sent = compactTimeKey(submittedAt)
    return [
      t(getHazardTypePresentation(reportType).labelKey),
      municipalityLabel,
      t(sent.key, { count: sent.count }),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  return (
    <section aria-labelledby="my-reports-title">
      <h2 id="my-reports-title" className={TITLE_CLASS}>
        {t('profile.myReportsTitle')}
      </h2>
      {error ? (
        <div role="alert" className="mt-2 rounded-3xl bg-[#FFE9E3] p-4 text-surface-900">
          <p className="m-0 text-base font-bold">
            {t(reports.length > 0 ? 'profile.staleBody' : 'reports.loadError')}
          </p>
          <button type="button" onClick={retry} className="btn btn--primary btn--full mt-3">
            {t('common.tryAgain')}
          </button>
        </div>
      ) : null}
      {reports.length > 0 ? (
        <ul className="m-0 mt-2 grid list-none grid-cols-1 gap-3 p-0">
          {[...reports]
            .sort((a, b) => b.submittedAt - a.submittedAt)
            .map((report) => (
              <li key={report.publicRef}>
                <ReportRow report={report} detail={detailFor(report)} />
              </li>
            ))}
        </ul>
      ) : error ? null : (
        <p role="status" className="m-0 mt-1 text-[0.9375rem] leading-snug text-surface-700">
          {loading ? t('track.loading') : t('profile.emptyBody')}
        </p>
      )}
    </section>
  )
}

function PawPrints() {
  const { t } = useLanguage()
  const [now] = useState(() => Date.now())
  const { paws } = useDailyQuestion(now)
  const gift = nextGift(paws)
  if (paws === 0) return null
  return (
    <span className="mt-2 flex items-start gap-1.5 text-[0.9375rem] font-semibold leading-snug">
      <PawPrint size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>
        {t(paws === 1 ? 'home.daily.pawsOne' : 'home.daily.pawsMany', { count: paws })}
        {gift
          ? `. ${t('home.daily.giftLeft', {
              count: gift.pawsLeft,
              gift: t(`home.gift.${gift.gift}`),
            })}.`
          : '.'}
      </span>
    </span>
  )
}

/** The go-bag, and the hill so far. In an emergency only the bag matters. */
function ReadyCard({ isEmergency }: { isEmergency: boolean }) {
  const { t } = useLanguage()
  const { packed } = useGoBag()
  return (
    <Link
      to={`/#${GO_BAG_SECTION_ID}`}
      className="flex items-center gap-4 rounded-[28px] bg-[#FFE3A3] p-5 text-[#4A2A00] no-underline"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[1.375rem] font-extrabold leading-tight">
          {t(isEmergency ? 'profile.ready.emergency' : 'profile.ready.title')}
        </span>
        <span className="mt-1 block text-[0.9375rem] font-semibold leading-snug">
          {packed.length > 0 || isEmergency
            ? t('profile.ready.bag', { count: packed.length, total: GO_BAG_ITEMS.length })
            : t('profile.ready.start')}
        </span>
        {isEmergency ? null : <PawPrints />}
      </span>
      <Backpack packed={packed} className="h-24 w-auto shrink-0" />
    </Link>
  )
}

function KeepReportsCard() {
  const { t } = useLanguage()
  return (
    <section className="rounded-3xl bg-surface-100 p-5 text-surface-900">
      <h2 className={TITLE_CLASS}>{t('profile.keep.title')}</h2>
      <p className="m-0 mt-1 text-[0.9375rem] leading-snug">{t('profile.keep.body')}</p>
      <Link to="/register" className="btn btn--primary btn--full mt-4 no-underline">
        <UserPlus size={20} aria-hidden="true" />
        {t('profile.pitch.cta')}
      </Link>
      <Link
        to="/login"
        className="mt-1 flex min-h-11 items-center justify-center text-center text-[0.9375rem] font-bold text-brand-600 no-underline"
      >
        {t('profile.signIn')}
      </Link>
    </section>
  )
}

const ROW_CLASS =
  'flex min-h-14 w-full items-center gap-3 border-0 bg-transparent px-0 py-2 text-left text-base font-bold text-surface-900 no-underline'

function RowFace({ Icon, labelKey }: { Icon: StatusIcon; labelKey: MessageKey }): ReactNode {
  const { t } = useLanguage()
  return (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-100">
        <Icon size={20} />
      </span>
      <span className="min-w-0 flex-1">{t(labelKey)}</span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-surface-500" />
    </>
  )
}

function MoreRows({
  isRegistered,
  leave,
}: Pick<ReturnType<typeof useAccount>, 'isRegistered' | 'leave'>) {
  const { t } = useLanguage()
  const { toast } = useToast()

  async function invite(): Promise<void> {
    const text = t('profile.invite.text')
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ text, url: window.location.origin })
      } else {
        await navigator.clipboard.writeText(`${text} ${window.location.origin}`)
        toast(t('profile.invite.copied'), 'success')
      }
    } catch (err: unknown) {
      // Closing the share sheet lands here too.
      console.warn('[profile] sharing did not finish:', err)
    }
  }

  return (
    <nav aria-label={t('profile.more')} className="divide-y divide-surface-200">
      <Link to="/lookup" className={ROW_CLASS}>
        <RowFace Icon={KeyRound} labelKey="profile.checkStatus" />
      </Link>
      <button
        type="button"
        className={ROW_CLASS}
        onClick={() => {
          void invite()
        }}
      >
        <RowFace Icon={Share2} labelKey="profile.invite.cta" />
      </button>
      <Link to="/settings" className={ROW_CLASS}>
        <RowFace Icon={Settings} labelKey="profile.settings" />
      </Link>
      {isRegistered ? (
        <button
          type="button"
          className={ROW_CLASS}
          onClick={() => {
            void leave()
          }}
        >
          <RowFace Icon={LogOut} labelKey="profile.signOut" />
        </button>
      ) : null}
    </nav>
  )
}

const THANKS_KEYS: readonly MessageKey[] = ['profile.thanksNone', 'profile.thanksOne']

function Greeting({
  name,
  sentCount,
  isEmergency,
}: {
  name: string
  sentCount: number
  isEmergency: boolean
}) {
  const { t } = useLanguage()
  const [now] = useState(() => Date.now())
  const { paws } = useDailyQuestion(now)
  const { packed } = useGoBag()
  const scene = isEmergency
    ? ({ sky: 'active', mood: 'alert', isCompact: true } as const)
    : ({
        sky: skyForHour(new Date(now).getHours()),
        mood: 'happy',
        gifts: earnedGifts(paws),
      } as const)
  return (
    <SceneHeader
      title={name ? t('profile.hello', { name }) : t('profile.helloGuest')}
      hasBag={packed.length > 0}
      {...scene}
    >
      <p className="mt-1">
        {t(THANKS_KEYS[sentCount] ?? 'profile.thanksMany', { count: sentCount })}
      </p>
    </SceneHeader>
  )
}

export function ProfileTab() {
  const { language } = useLanguage()
  const reports = useMyActiveReports()
  const { name, isRegistered, leave } = useAccount()
  const { level } = useTownWatch(useHomeTown())

  return (
    <div lang={language} className="h-full overflow-y-auto bg-white">
      <div className="mx-auto w-full max-w-lg pb-12">
        <Greeting
          name={name}
          sentCount={reports.reports.length}
          isEmergency={level !== 'calm' && level !== 'unknown'}
        />

        <div className="grid grid-cols-1 gap-6 px-4 pt-5">
          <MyReports reports={reports} />
          <ReadyCard isEmergency={level !== 'calm'} />
          <MoreRows isRegistered={isRegistered} leave={leave} />
          {isRegistered ? null : <KeepReportsCard />}
        </div>
      </div>
    </div>
  )
}
