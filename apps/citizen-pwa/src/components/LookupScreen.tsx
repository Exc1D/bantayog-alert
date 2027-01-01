import { skyForHour } from '@bantayog/shared-ui/sky'
import { useState, type SyntheticEvent } from 'react'
import { httpsCallable } from 'firebase/functions'
import { useNavigate } from 'react-router-dom'
import { useOnlineStatus } from '../hooks/useOnlineStatus.js'
import { useLanguage } from '../hooks/useLanguage.js'
import type { MessageKey } from '../utils/translations.js'
import { statusMeta } from '../utils/incident-meta.js'
import { BackButton } from './BackButton.js'
import { FIELD_CLASS } from './field-class.js'
import { SceneHeader } from './SceneHeader.js'
import { loadReports } from '../services/localForageReports.js'
import {
  fns,
  hasFirebaseConfig,
  ensureSignedIn,
  FIREBASE_ENV_ERROR_MESSAGE,
} from '../services/firebase.js'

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
  'functions/unauthenticated': 'lookup.refresh',
  unauthenticated: 'lookup.refresh',
  'functions/resource-exhausted': 'lookup.rateLimited',
  'resource-exhausted': 'lookup.rateLimited',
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

/** What the server tells about a report this phone does not have. */
interface FoundReport {
  publicRef: string
  status: string
  lastStatusAt: number
  municipalityLabel: string
}

function isFoundReport(data: unknown): data is FoundReport {
  if (!data || typeof data !== 'object') return false
  const { publicRef, status, lastStatusAt, municipalityLabel } = data as Record<string, unknown>
  return (
    typeof publicRef === 'string' &&
    typeof status === 'string' &&
    typeof lastStatusAt === 'number' &&
    typeof municipalityLabel === 'string'
  )
}

async function lookUpOnServer(secret: string): Promise<FoundReport> {
  if (!hasFirebaseConfig()) throw new Error(FIREBASE_ENV_ERROR_MESSAGE)
  await ensureSignedIn()
  const { data } = await httpsCallable(fns(), 'requestLookup')({ secret })
  if (!isFoundReport(data)) {
    console.error('[LookupScreen] Invalid lookup response:', data)
    throw new Error('Invalid server response.')
  }
  return data
}

const FOUND_DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** The answer for a report sent from another phone, which has no tracking page here. */
function FoundReportCard({ report }: { report: FoundReport }) {
  const { t } = useLanguage()
  const status = statusMeta(report.status)
  return (
    <section role="status" className="mt-6 rounded-3xl bg-brand-100 p-5 text-surface-900">
      <p className="m-0 text-sm font-bold">{t('lookup.foundTitle')}</p>
      <h2 className="m-0 mt-1 font-display text-2xl font-extrabold leading-tight">
        {t(status.labelKey)}
      </h2>
      <p className="m-0 mt-2 text-[0.9375rem] leading-snug">
        {report.municipalityLabel} · {report.publicRef}
      </p>
      <p className="m-0 text-[0.9375rem] leading-snug">
        {t('lookup.foundUpdated', { time: FOUND_DATE.format(new Date(report.lastStatusAt)) })}
      </p>
    </section>
  )
}

export function LookupScreen() {
  const navigate = useNavigate()
  const { isOnline, navigatorOnline } = useOnlineStatus()
  const [secret, setSecret] = useState('')
  const { language, t } = useLanguage()
  const [error, setError] = useState<LookupProblem | null>(null)
  const [found, setFound] = useState<FoundReport | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  async function handleSubmit(event: SyntheticEvent): Promise<void> {
    event.preventDefault()
    setError(null)
    setFound(null)
    const code = normalizeSecretCode(secret)
    if (!code) {
      setError('lookup.empty')
      return
    }
    setIsLoading(true)
    try {
      const saved = (await loadReports()).find((report) => report.secret === code)
      if (saved) {
        void navigate(`/track/${encodeURIComponent(saved.publicRef)}`)
        return
      }
      if (!isOnline || !navigatorOnline) {
        setError('lookup.offline')
        return
      }
      setFound(await lookUpOnServer(code))
    } catch (err: unknown) {
      console.error('[LookupScreen] requestLookup failed:', err)
      setError(lookupProblemFor(err))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-10">
        <SceneHeader
          title={t('lookup.heading')}
          sky={skyForHour(new Date().getHours())}
          mood="lost"
          isCompact
          controls={<BackButton />}
        >
          <p className="mt-1">{t('lookup.intro')}</p>
        </SceneHeader>
        <form
          className="px-4 pt-5"
          onSubmit={(event) => {
            void handleSubmit(event)
          }}
        >
          <label className="block text-base font-bold text-surface-900">
            {t('lookup.codeLabel')}
            <input
              type="text"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={secret}
              onChange={(event) => {
                setSecret(event.target.value)
              }}
              required
              maxLength={64}
              placeholder={t('lookup.codePlaceholder')}
              className={`${FIELD_CLASS} font-mono uppercase tracking-widest placeholder:normal-case placeholder:tracking-normal`}
            />
          </label>
          <button type="submit" disabled={isLoading} className="btn btn--primary btn--full mt-4">
            {t(isLoading ? 'lookup.searching' : 'lookup.submit')}
          </button>
          {error ? (
            <p role="alert" className="m-0 mt-4 text-base font-bold leading-snug text-danger-600">
              {error === 'config' ? FIREBASE_ENV_ERROR_MESSAGE : t(error)}
            </p>
          ) : null}
          {found ? <FoundReportCard report={found} /> : null}
        </form>
      </div>
    </main>
  )
}
