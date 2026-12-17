import { useNavigate } from 'react-router-dom'
import {
  ClipboardList,
  Search,
  Settings,
  User as UserIcon,
  Award,
  ShieldCheck,
  ChevronRight,
  LogOut,
  CheckCircle,
} from 'lucide-react'
import { DeleteSheet } from './DeleteSheet.js'
import { getHazardTypePresentation } from '../utils/status-registry.js'
import { useLanguage } from '../hooks/useLanguage.js'
import type { MessageKey } from '../utils/translations.js'
import type { ReportStatus } from '@bantayog/shared-types'
import { useProfileTab } from './ProfileTab/useProfileTab.js'
import { MilestoneTracker } from './ProfileTab/components/MilestoneTracker.js'
import { BadgeList } from './ProfileTab/components/BadgeList.js'
import { ReportCard } from './ProfileTab/components/ReportCard.js'

export const WITHDRAWABLE_STATUSES = new Set<ReportStatus | 'queued'>([
  'queued',
  'new',
  'awaiting_verify',
])

/* ── Guardian pitch card ── */
const PITCH_PERKS: MessageKey[] = [
  'profile.pitch.perkDevices',
  'profile.pitch.perkSkill',
  'profile.pitch.perkUpdates',
]

function GuardianPitchCard({ onRegister }: { onRegister: () => void }) {
  const { t } = useLanguage()
  return (
    <div className="mx-4 mt-4 bg-brand-600 rounded-2xl p-5 shadow-lg">
      <div className="flex items-center gap-2 mb-2">
        <ShieldCheck size={16} className="text-white/90" />
        <span className="text-white/90 text-xs font-bold uppercase tracking-wider">
          {t('profile.pitch.eyebrow')}
        </span>
      </div>
      <h2 className="m-0 text-white text-xl font-bold leading-tight mb-1">
        {t('profile.pitch.title')}
      </h2>
      <p className="m-0 text-white/90 text-sm mb-4 leading-relaxed">
        {/* The network's motto: Filipino in every language. */}
        <span lang="fil">Samahan mo kaming magbantay.</span> {t('profile.pitch.body')}
      </p>
      <div className="flex flex-col gap-2 mb-4">
        {PITCH_PERKS.map((key) => (
          <div key={key} className="flex items-center gap-2">
            <CheckCircle size={14} className="text-white/80 shrink-0" />
            <span className="text-white/90 text-xs">{t(key)}</span>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={onRegister}
        className="w-full py-3 rounded-xl bg-white text-brand-600 font-bold text-sm active:bg-brand-50 transition-colors cursor-pointer border-none"
      >
        {t('profile.pitch.cta')}
      </button>
    </div>
  )
}

/* ── Skeleton card ── */
function SkeletonCard() {
  return (
    <div className="bg-white rounded-xl p-3.5 mb-2 border border-surface-200 motion-safe:animate-pulse">
      <div className="flex gap-2.5">
        <div className="w-6 h-6 rounded-full bg-surface-200 shrink-0" />
        <div className="flex-1">
          <div className="h-3.5 w-1/2 bg-surface-200 rounded mb-2" />
          <div className="h-3 w-[35%] bg-surface-200 rounded mb-2.5" />
          <div className="h-[18px] w-20 bg-surface-200 rounded-full" />
        </div>
      </div>
    </div>
  )
}

/* ── Main component ── */
export function ProfileTab() {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const {
    user,
    authLoading,
    reports,
    loading,
    reportsError,
    retryReports,
    withdrawReport,
    signOutError,
    daysAsGuardian,
    isPseudonymous,
    isRegistered,
    initials,
    verifiedCount,
    resolvedCount,
    uniqueAreas,
    badges,
    setWithdrawReport,
    handleSignOut,
    handleShare,
    handleWithdrawReport,
  } = useProfileTab()

  if (authLoading) {
    return (
      <div
        lang={language}
        className="h-full overflow-y-auto"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="px-4 py-12 text-center">
          <SkeletonCard />
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div
        lang={language}
        className="h-full overflow-y-auto bg-surface-100"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {/* Hero */}
        <div className="bg-brand-600 px-4 pt-12 pb-8">
          <div className="flex flex-col items-center gap-3">
            <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center">
              <ShieldCheck size={32} className="text-white/70" />
            </div>
            <div className="text-center">
              <h1 className="m-0 text-lg font-bold text-white">{t('profile.guest.title')}</h1>
              <p className="m-0 text-sm text-white/90 mt-0.5">{t('profile.guest.subtitle')}</p>
            </div>
          </div>
        </div>

        {/* Main pitch */}
        <GuardianPitchCard
          onRegister={() => {
            void navigate('/register')
          }}
        />

        {/* Locked badge previews — what you'll earn */}
        <div className="mx-4 mt-5">
          <div className="flex items-center gap-2 mb-3">
            <Award size={16} className="text-surface-400" />
            <h2 className="m-0 text-sm font-semibold text-surface-500">
              {t('profile.badges.title')}
            </h2>
            <span className="text-[10px] text-surface-400 ml-auto">
              {t('profile.guest.skillsHint')}
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {/* Badge previews locked */}
          </div>
        </div>

        {/* Track existing report */}
        <div className="mx-4 mt-4">
          <button
            type="button"
            onClick={() => {
              void navigate('/lookup')
            }}
            className="w-full flex items-center gap-3 px-4 py-3.5 bg-white rounded-xl border border-surface-200 shadow-sm active:bg-surface-50 transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-surface-100 flex items-center justify-center shrink-0">
              <Search size={16} className="text-surface-600" />
            </div>
            <div className="flex-1 text-left">
              <p className="m-0 text-sm font-semibold text-surface-900">
                {t('profile.checkStatus')}
              </p>
              <p className="m-0 text-xs text-surface-400">{t('profile.checkStatusHint')}</p>
            </div>
          </button>
        </div>

        {/* Settings — accessible before registration */}
        <div className="mx-4 mt-4 bg-white rounded-xl border border-surface-200 shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => {
              void navigate('/settings')
            }}
            aria-label={t('profile.settings')}
            className="w-full flex items-center justify-between px-4 py-3.5 bg-transparent border-none cursor-pointer text-left"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-surface-100 flex items-center justify-center">
                <Settings size={16} className="text-surface-600" />
              </div>
              <div>
                <p className="m-0 text-sm font-semibold text-surface-900">
                  {t('profile.settings')}
                </p>
                <p className="m-0 text-xs text-surface-400">{t('profile.settingsHintGuest')}</p>
              </div>
            </div>
            <ChevronRight size={16} className="text-surface-400" />
          </button>
        </div>

        <div className="h-8" />
      </div>
    )
  }

  return (
    <div
      lang={language}
      className="h-full overflow-y-auto bg-surface-100"
      style={{ WebkitOverflowScrolling: 'touch' }}
    >
      {/* Teal hero header */}
      <div className="bg-brand-600 px-4 pt-12 pb-8">
        <div className="flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center">
            {initials ? (
              <span className="text-xl font-bold text-white">{initials}</span>
            ) : (
              <UserIcon size={32} className="text-white/80" />
            )}
          </div>
          <div className="text-center">
            <h1 className="m-0 text-lg font-bold text-white">
              {isRegistered
                ? (user.displayName ?? t('profile.myReportsTitle'))
                : t('profile.anonymous')}
            </h1>
            <p className="m-0 text-sm text-white/90 mt-0.5">
              {t(isRegistered ? 'profile.registered' : 'profile.guest')}
            </p>
          </div>
          <div className="flex gap-2 flex-wrap justify-center">
            <span className="bg-white/20 text-white text-xs font-semibold px-3 py-1 rounded-full">
              {t(reports.length === 1 ? 'profile.submittedOne' : 'profile.submittedMany', {
                count: reports.length,
              })}
            </span>
            {daysAsGuardian > 0 && (
              <span className="bg-white/20 text-white text-xs font-semibold px-3 py-1 rounded-full">
                {t('profile.daysAsGuardian', { count: daysAsGuardian })}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Guardian pitch for anonymous (pseudonymous) users */}
      {isPseudonymous && (
        <GuardianPitchCard
          onRegister={() => {
            void navigate('/register')
          }}
        />
      )}

      {/* Login link for anonymous users */}
      {isPseudonymous && (
        <div className="mx-4 mt-3">
          <button
            type="button"
            onClick={() => {
              void navigate('/login')
            }}
            className="inline-block w-full px-4 py-2 h-11 bg-brand-600 text-white text-sm font-medium rounded-lg hover:bg-brand-700 transition-colors border-none cursor-pointer"
          >
            {t('profile.signIn')}
          </button>
        </div>
      )}

      {/* Lifecycle feedback stays ahead of rewards so citizens see real response progress first. */}
      {reports.length > 0 && <MilestoneTracker reports={reports} />}

      {/* Stats grid — Your Impact */}
      <div className="grid grid-cols-2 gap-3 mx-4 mt-4">
        <div className="bg-white rounded-xl p-4 border border-surface-200 shadow-sm">
          <p className="m-0 text-2xl font-bold text-surface-900">{reports.length}</p>
          <p className="m-0 text-xs text-surface-500 mt-0.5">{t('profile.stats.submitted')}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-surface-200 shadow-sm">
          <p className="m-0 text-2xl font-bold text-brand-500">{verifiedCount}</p>
          <p className="m-0 text-xs text-surface-500 mt-0.5">{t('profile.stats.verified')}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-surface-200 shadow-sm">
          <p className="m-0 text-2xl font-bold text-success-500">{resolvedCount}</p>
          <p className="m-0 text-xs text-surface-500 mt-0.5">{t('profile.stats.resolved')}</p>
        </div>
        <div className="bg-white rounded-xl p-4 border border-surface-200 shadow-sm">
          <p className="m-0 text-2xl font-bold text-surface-900">
            {uniqueAreas > 0 ? uniqueAreas : t('profile.stats.none')}
          </p>
          <p className="m-0 text-xs text-surface-500 mt-0.5">{t('profile.stats.areas')}</p>
        </div>
      </div>

      {/* Badges — always visible for motivational progress */}
      <BadgeList badges={badges} />

      {/* Share prompt */}
      {reports.length > 0 && (
        <div className="mx-4 mt-4 bg-brand-50 rounded-xl border border-brand-200 p-4">
          <p className="m-0 text-sm font-semibold text-surface-900 mb-1">
            {t(reports.length === 1 ? 'profile.share.titleOne' : 'profile.share.titleMany', {
              count: reports.length,
            })}
          </p>
          <p className="m-0 text-xs text-surface-500 mb-3">
            {t('profile.share.body')}
            {language === 'en' ? (
              <>
                {' '}
                <span lang="fil">Ibahagi ang iyong kontribusyon.</span>
              </>
            ) : null}
          </p>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="text-xs font-semibold text-brand-500 border border-brand-300 bg-white rounded-lg px-3 py-2 active:bg-brand-50 transition-colors cursor-pointer"
          >
            {t('profile.share.cta')}
          </button>
        </div>
      )}

      {/* Settings card */}
      <div className="mx-4 mt-4 bg-white rounded-xl border border-surface-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => {
            void navigate('/settings')
          }}
          aria-label={t('profile.settings')}
          className="w-full flex items-center justify-between px-4 py-3.5 bg-transparent border-none cursor-pointer text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-surface-100 flex items-center justify-center">
              <Settings size={16} className="text-surface-600" />
            </div>
            <div>
              <p className="m-0 text-sm font-semibold text-surface-900">{t('profile.settings')}</p>
              <p className="m-0 text-xs text-surface-400">{t('profile.settingsHint')}</p>
            </div>
          </div>
          <ChevronRight size={16} className="text-surface-400" />
        </button>
      </div>

      {/* Track existing report */}
      <div className="mx-4 mt-4">
        <button
          type="button"
          onClick={() => {
            void navigate('/lookup')
          }}
          className="w-full flex items-center gap-3 px-4 py-3.5 bg-white rounded-xl border border-surface-200 shadow-sm active:bg-surface-50 transition-colors cursor-pointer"
        >
          <div className="w-8 h-8 rounded-full bg-surface-100 flex items-center justify-center shrink-0">
            <Search size={16} className="text-surface-600" />
          </div>
          <div className="flex-1 text-left">
            <p className="m-0 text-sm font-semibold text-surface-900">{t('profile.checkStatus')}</p>
            <p className="m-0 text-xs text-surface-400">{t('profile.checkStatusHint')}</p>
          </div>
        </button>
      </div>

      {/* My Reports list */}
      <div className="px-4 pt-4">
        <h2 className="text-sm font-semibold text-surface-700 mb-3">
          {t('profile.myReportsTitle')}
        </h2>
        {loading && reports.length === 0 ? (
          <>
            <SkeletonCard />
            <SkeletonCard />
          </>
        ) : reportsError && reports.length === 0 ? (
          <div
            role="alert"
            className="rounded-xl border border-danger-200 bg-white px-4 py-6 text-center shadow-sm"
          >
            <div className="mb-2 flex justify-center">
              <ClipboardList size={40} className="text-danger-500" />
            </div>
            <p className="m-0 mb-1.5 font-bold text-surface-900 text-[0.9375rem]">
              {t('profile.reportsError')}
            </p>
            <p className="m-0 mb-4 text-[0.8125rem] text-surface-500">
              {t('profile.reportsErrorBody')}
            </p>
            <button type="button" className="btn btn--primary" onClick={retryReports}>
              {t('profile.retry')}
            </button>
          </div>
        ) : reports.length === 0 ? (
          <div role="status" className="py-9 text-center">
            <div className="mb-2 flex justify-center">
              <ClipboardList size={40} className="text-surface-400" />
            </div>
            <p className="m-0 mb-1.5 font-bold text-surface-900 text-[0.9375rem]">
              {t('profile.empty')}
            </p>
            <p className="m-0 mb-5 text-[0.8125rem] text-surface-500">
              {t('profile.emptyBody')}
              {language === 'en' ? (
                <span lang="fil" className="block text-[0.6875rem] text-surface-400 mt-1 italic">
                  Ang iyong mga ulat ay makikita dito.
                </span>
              ) : null}
            </p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                void navigate('/report')
              }}
            >
              {t('profile.emptyCta')}
            </button>
          </div>
        ) : (
          <>
            {reportsError && (
              <div
                role="status"
                className="mb-3 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3"
              >
                <p className="m-0 text-sm font-semibold text-surface-900">
                  {t('profile.staleTitle')}
                </p>
                <p className="m-0 mt-1 text-xs text-surface-600">{t('profile.staleBody')}</p>
                <button
                  type="button"
                  className="mt-3 text-xs font-semibold text-brand-600 border border-brand-300 bg-white rounded-lg px-3 py-2 active:bg-brand-50 transition-colors cursor-pointer"
                  onClick={retryReports}
                >
                  {t('profile.retry')}
                </button>
              </div>
            )}
            {reports.map((report) => (
              <ReportCard
                key={report.publicRef}
                report={report}
                onTap={() => {
                  void navigate(`/track/${encodeURIComponent(report.publicRef)}`)
                }}
                {...(WITHDRAWABLE_STATUSES.has(report.status)
                  ? {
                      onWithdraw: () => {
                        setWithdrawReport(report)
                      },
                    }
                  : {})}
              />
            ))}
          </>
        )}
      </div>

      <DeleteSheet
        open={withdrawReport !== null}
        publicRef={withdrawReport?.publicRef ?? ''}
        reportType={
          withdrawReport ? t(getHazardTypePresentation(withdrawReport.reportType).labelKey) : ''
        }
        onConfirm={() => {
          if (withdrawReport) void handleWithdrawReport(withdrawReport)
        }}
        onCancel={() => {
          setWithdrawReport(null)
        }}
      />

      {/* Sign out */}
      <div className="mx-4 mt-5 pt-5 border-t border-surface-200 pb-2 flex justify-center">
        {signOutError && (
          <p role="alert" className="m-0 mb-2 text-xs text-danger-500">
            {t('profile.signOutFailed')}
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            void handleSignOut()
          }}
          className="flex items-center gap-2 text-sm font-medium text-danger-500 bg-transparent border-none cursor-pointer p-0"
        >
          <LogOut size={16} />
          {t('profile.signOut')}
        </button>
      </div>

      {/* Bottom padding for nav bar */}
      <div className="h-8" />
    </div>
  )
}
