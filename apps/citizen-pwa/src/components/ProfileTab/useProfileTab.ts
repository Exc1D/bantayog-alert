import { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { Award, ShieldCheck, HeartHandshake, MapPin } from 'lucide-react'
import { useMyActiveReports } from '../../hooks/useMyActiveReports'
import { cancelReport } from '../../services/callables'
import { deleteReport } from '../../services/localForageReports'
import { useToast } from '../../hooks/useToast'
import { auth, hasFirebaseConfig } from '../../services/firebase'
import type { MyReport } from '../MapTab/types.js'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { MessageKey } from '../../utils/translations.js'

export interface ProfileTabState {
  user: User | null
  authLoading: boolean
  reports: MyReport[]
  loading: boolean
  reportsError: string | null
  retryReports: () => void
  withdrawReport: MyReport | null
  signOutError: boolean
  daysAsGuardian: number
  isPseudonymous: boolean
  isRegistered: boolean
  initials: string
  verifiedCount: number
  resolvedCount: number
  uniqueAreas: number
  badges: ReturnType<typeof useBadges>
  setWithdrawReport: (report: MyReport | null) => void
  handleSignOut: () => Promise<void>
  handleShare: () => Promise<void>
  handleWithdrawReport: (report: MyReport) => Promise<void>
}

export function useProfileTab(): ProfileTabState {
  const navigate = useNavigate()
  const { reports, loading, error: reportsError, retry: retryReports } = useMyActiveReports()
  const { toast } = useToast()
  const { t } = useLanguage()
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(() => hasFirebaseConfig())
  const [withdrawReport, setWithdrawReport] = useState<MyReport | null>(null)
  const [signOutError, setSignOutError] = useState(false)

  useEffect(() => {
    if (!hasFirebaseConfig()) return
    const unsub = onAuthStateChanged(auth(), (u) => {
      setUser(u)
      setAuthLoading(false)
    })
    return unsub
  }, [])

  const isPseudonymous = user?.isAnonymous === true
  const isRegistered = user !== null && !user.isAnonymous

  const verifiedCount = reports.filter((r) => r.status === 'verified').length
  const initials =
    isRegistered && user.displayName ? user.displayName.slice(0, 2).toUpperCase() : ''

  const resolvedCount = reports.filter(
    (r) => r.status === 'resolved' || r.status === 'closed',
  ).length
  const uniqueAreas = new Set(reports.map((r) => r.municipalityLabel).filter(Boolean)).size

  const [daysAsGuardian, setDaysAsGuardian] = useState(0)
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (reports.length === 0) {
      setDaysAsGuardian(0)
      return
    }
    const minTs = reports.reduce((min, r) => Math.min(min, r.submittedAt), Infinity)
    setDaysAsGuardian(Math.max(1, Math.floor((Date.now() - minTs) / 86400000)))
  }, [reports])
  /* eslint-enable react-hooks/set-state-in-effect */

  const badges = useBadges(reports)

  const handleSignOut = async () => {
    setSignOutError(false)
    try {
      await signOut(auth())
      void navigate('/', { replace: true })
    } catch {
      setSignOutError(true)
    }
  }

  const handleShare = async () => {
    const text = t(reports.length === 1 ? 'profile.share.textOne' : 'profile.share.textMany', {
      count: reports.length,
    })
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ text, url: window.location.origin })
      } else {
        await navigator.clipboard.writeText(text)
      }
    } catch {
      // user cancelled or API unavailable
    }
  }

  const handleWithdrawReport = async (report: MyReport) => {
    if (report.id) {
      try {
        await cancelReport(report.id)
        toast(t('withdraw.done'), 'success')
      } catch (err: unknown) {
        console.error('[profile] withdrawing the report failed:', err)
        toast(t('withdraw.failed'), 'error')
        return
      }
    }
    try {
      await deleteReport(report.publicRef)
    } catch (err: unknown) {
      console.warn('Failed to cleanup local report cache after withdraw', err)
    }
    setWithdrawReport(null)
  }

  return {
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
  }
}

/* ── Badge system ── */
interface BadgeDef {
  id: string
  labelKey: MessageKey
  descriptionKey: MessageKey
  Icon: React.ComponentType<{ size?: number; className?: string }>
  earned: boolean
}

const BADGE_DEFS: Omit<BadgeDef, 'earned'>[] = [
  {
    id: 'first-report',
    labelKey: 'profile.badges.firstReport',
    descriptionKey: 'profile.badges.firstReportBody',
    Icon: Award,
  },
  {
    id: 'verified-reporter',
    labelKey: 'profile.badges.verified',
    descriptionKey: 'profile.badges.verifiedBody',
    Icon: ShieldCheck,
  },
  {
    id: 'community-helper',
    labelKey: 'profile.badges.helper',
    descriptionKey: 'profile.badges.helperBody',
    Icon: HeartHandshake,
  },
  {
    id: 'active-citizen',
    labelKey: 'profile.badges.localSignal',
    descriptionKey: 'profile.badges.localSignalBody',
    Icon: MapPin,
  },
]

function useBadges(reports: MyReport[]): BadgeDef[] {
  const count = reports.length
  const verifiedCount = reports.filter((r) => r.status === 'verified').length
  return useMemo(
    () =>
      BADGE_DEFS.map((def) => ({
        ...def,
        earned:
          def.id === 'first-report'
            ? count >= 1
            : def.id === 'verified-reporter'
              ? verifiedCount >= 1
              : def.id === 'community-helper'
                ? count >= 3
                : count >= 5,
      })),
    [count, verifiedCount],
  )
}

export { useBadges }
export type { BadgeDef }
