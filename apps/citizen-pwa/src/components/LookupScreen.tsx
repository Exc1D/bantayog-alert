import { useState, useRef, useEffect } from 'react'
import { httpsCallable } from 'firebase/functions'
import { ArrowLeft, KeyRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useOnlineStatus } from '../hooks/useOnlineStatus.js'
import { useLanguage } from '../hooks/useLanguage.js'
import type { MessageKey } from '../utils/translations.js'
import { loadReports } from '../services/localForageReports.js'
import {
  fns,
  hasFirebaseConfig,
  ensureSignedIn,
  FIREBASE_ENV_ERROR_MESSAGE,
} from '../services/firebase.js'

// English fallback the map shows when it gets no message of its own; the
// lookup itself passes the message in the chosen language.
export const LOOKUP_SUCCESS_MESSAGE = 'Report found — tracking enabled'

// A message key, or 'config' for a build without Firebase settings: that one is
// a developer's error and stays in English.
type LookupProblem = MessageKey | 'config'

const LOOKUP_ERROR_MAP: Record<string, MessageKey> = {
  'functions/not-found': 'lookup.notFound',
  'not-found': 'lookup.notFound',
  'functions/permission-denied': 'lookup.notFound',
  'permission-denied': 'lookup.notFound',
  'functions/unavailable': 'lookup.offline',
  unavailable: 'lookup.offline',
  offline: 'lookup.offline',
  'functions/unauthenticated': 'lookup.refresh',
  unauthenticated: 'lookup.refresh',
  'functions/resource-exhausted': 'lookup.rateLimited',
  'resource-exhausted': 'lookup.rateLimited',
}

class LookupError extends Error {
  readonly code: string
  constructor(message: string, code: string) {
    super(message)
    this.name = 'LookupError'
    this.code = code
  }
}

function isNetworkTypeError(err: unknown): boolean {
  return (
    err instanceof Error &&
    /\b(failed to fetch|failed to fetch resource|network error|network request failed)\b/i.test(
      err.message,
    )
  )
}

function normalizeSecretCode(secret: string): string {
  return secret.replace(/[^a-z0-9]/gi, '').toUpperCase()
}

function lookupProblemFor(err: unknown): LookupProblem {
  if (!hasFirebaseConfig()) return 'config'
  if (isNetworkTypeError(err)) return 'lookup.offline'
  const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : ''
  return LOOKUP_ERROR_MAP[code] ?? 'lookup.failed'
}

async function performLookup(
  trimmedSecret: string,
  isOnline: boolean,
  navigatorOnline: boolean,
): Promise<string> {
  const localReports = await loadReports()
  const localMatch = localReports.find((report) => report.secret === trimmedSecret)
  if (localMatch) {
    return localMatch.publicRef
  }
  if (!isOnline || !navigatorOnline) {
    throw new LookupError('offline', 'offline')
  }
  if (!hasFirebaseConfig()) {
    throw new Error(FIREBASE_ENV_ERROR_MESSAGE)
  }
  await ensureSignedIn()
  const res = await httpsCallable(fns(), 'requestLookup')({ secret: trimmedSecret })
  const data = res.data
  if (
    !data ||
    typeof data !== 'object' ||
    !('publicRef' in data) ||
    typeof data.publicRef !== 'string'
  ) {
    console.error('[LookupScreen] Invalid lookup response:', data)
    throw new Error('Invalid server response.')
  }
  return data.publicRef
}

function navigateToTrackedReport(
  navigate: ReturnType<typeof useNavigate>,
  publicRef: string,
  successMessage: string,
): void {
  void navigate('/map', {
    state: {
      selectedReportPublicRef: publicRef,
      lookupSuccessMessage: successMessage,
    },
  })
}

export function LookupScreen() {
  const navigate = useNavigate()
  const { isOnline, navigatorOnline } = useOnlineStatus()
  const [secret, setSecret] = useState('')
  const { t } = useLanguage()
  const [error, setError] = useState<LookupProblem | null>(null)
  const [loading, setLoading] = useState(false)
  const isMountedRef = useRef(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  async function handleSubmit(e: React.SyntheticEvent): Promise<void> {
    e.preventDefault()
    setError(null)
    const trimmedSecret = normalizeSecretCode(secret)
    if (!trimmedSecret) {
      setError('lookup.empty')
      return
    }
    setLoading(true)
    try {
      const publicRef = await performLookup(trimmedSecret, isOnline, navigatorOnline)
      if (!isMountedRef.current) return
      navigateToTrackedReport(navigate, publicRef, t('lookup.found'))
    } catch (e: unknown) {
      console.error('[LookupScreen] requestLookup failed:', e)
      if (isMountedRef.current) {
        setError(lookupProblemFor(e))
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false)
      }
    }
  }

  return (
    <div className="flex flex-col min-h-[100dvh] bg-surface-100">
      <div className="flex items-center gap-3 px-4 pt-12 pb-6 bg-brand-500 text-white">
        <button
          type="button"
          onClick={() => {
            window.history.back()
          }}
          className="border-0 bg-transparent cursor-pointer p-0"
          aria-label={t('common.back')}
        >
          <ArrowLeft size={20} color="#fff" />
        </button>
        <h1 className="m-0 font-bold text-xl">{t('lookup.title')}</h1>
      </div>

      <div className="flex-1 px-4 pt-6">
        <h2 className="mb-1 text-xl font-extrabold text-surface-900">{t('lookup.heading')}</h2>
        <p className="mb-6 text-sm text-surface-600">{t('lookup.intro')}</p>

        <form
          onSubmit={(e) => {
            void handleSubmit(e)
          }}
        >
          <label className="block mb-6">
            <span className="flex items-center gap-1 text-xs font-semibold mb-2 text-brand-600">
              <KeyRound size={14} />
              {t('lookup.codeLabel')}
            </span>
            <input
              type="password"
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              value={secret}
              onChange={(e) => {
                setSecret(e.target.value)
              }}
              required
              maxLength={64}
              className="font-mono tracking-widest w-full h-12 rounded-xl px-4 text-base bg-white border border-surface-200 outline-none focus:border-brand-500 motion-safe:transition-colors motion-safe:duration-200"
              placeholder={t('lookup.codePlaceholder')}
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className={`w-full h-14 rounded-xl text-white font-semibold text-base border-0 bg-brand-600 hover:bg-brand-700 transition-colors ${loading ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            {loading ? t('lookup.searching') : t('lookup.submit')}
          </button>
        </form>

        {error && (
          <div role="alert" className="mt-4">
            <p className="text-danger-600 text-sm font-semibold">
              {error === 'config' ? FIREBASE_ENV_ERROR_MESSAGE : t(error)}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
