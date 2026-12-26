import { useState, useEffect, useCallback, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

// fallow-ignore-file security-sink
import { onAuthStateChanged, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { BackButton } from '../components/BackButton.js'
import { Toggle } from '../components/Toggle.js'
import { DeleteAccountFlow } from '../components/DeleteAccountFlow.js'
import { useToast } from '../hooks/useToast.js'
import { useFcmToken } from '../hooks/useFcmToken.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { LanguagePicker } from '../components/LanguagePicker.js'
import { auth, hasFirebaseConfig } from '../services/firebase.js'
import { requestAnonymousDeletion, requestDataExport } from '../services/callables.js'
import {
  getAlertSoundsEnabled,
  getAutoLocationEnabled,
  getOfflineModeEnabled,
  SETTINGS_KEYS,
} from '../lib/userSettings.js'

const ROW_CLASS =
  'block min-h-14 w-full border-0 bg-transparent px-0 py-3.5 text-left text-base font-bold leading-snug text-surface-900 no-underline'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="m-0 font-display text-xl font-extrabold leading-tight text-brand-600">
        {title}
      </h2>
      <div className="divide-y divide-surface-200">{children}</div>
    </section>
  )
}

function SwitchRow({
  label,
  hint,
  isOn,
  isDisabled = false,
  onChange,
}: {
  label: string
  hint?: string
  isOn: boolean
  isDisabled?: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 py-1">
      <span className="text-base font-bold leading-snug text-surface-900">
        {label}
        {hint ? <span className="block text-sm font-normal text-surface-700">{hint}</span> : null}
      </span>
      <Toggle checked={isOn} onChange={onChange} label={label} disabled={isDisabled} />
    </div>
  )
}

export function SettingsPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { language, t } = useLanguage()
  const { enabled, requestPermission, disable } = useFcmToken()
  const [user, setUser] = useState<User | null>(null)
  const [offlineMode, setOfflineMode] = useState(getOfflineModeEnabled)
  const [alertSounds, setAlertSounds] = useState(getAlertSoundsEnabled)
  const [autoLocation, setAutoLocation] = useState(getAutoLocationEnabled)

  useEffect(() => {
    if (!hasFirebaseConfig()) return
    return onAuthStateChanged(auth(), (u) => {
      setUser(u)
    })
  }, [])

  const handleOfflineToggle = (v: boolean) => {
    setOfflineMode(v)
    try {
      localStorage.setItem(SETTINGS_KEYS.offlineMode, String(v))
    } catch (e) {
      console.error('Failed to set bantayog_offline_mode:', v, e)
      setOfflineMode((prev) => !prev)
    }
  }

  const handleAlertSoundsToggle = (next: boolean) => {
    setAlertSounds(next)
    try {
      localStorage.setItem(SETTINGS_KEYS.alertSounds, String(next))
    } catch (err) {
      console.error('Failed to persist alert sounds setting:', err)
      setAlertSounds((prev) => !prev)
    }
  }

  const handleAutoLocationToggle = (next: boolean) => {
    setAutoLocation(next)
    try {
      localStorage.setItem(SETTINGS_KEYS.autoLocation, String(next))
    } catch (err) {
      console.error('Failed to persist auto-location setting:', err)
      setAutoLocation((prev) => !prev)
    }
  }

  const handleDataExport = async () => {
    try {
      const { downloadUrl } = await requestDataExport()
      const response = await fetch(downloadUrl)
      if (!response.ok) {
        throw new Error(`Download failed: ${String(response.status)}`)
      }
      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = objectUrl
      a.download = 'bantayog-export.json'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(objectUrl)
      toast(t('settings.exportStarted'), 'success')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('resource-exhausted')) {
        toast(t('settings.exportRateLimited'), 'info')
      } else {
        toast(t('settings.exportFailed'), 'error')
      }
    }
  }

  const handleDeleteSessionData = useCallback(async () => {
    if (!user?.isAnonymous) return
    if (!window.confirm(t('settings.deleteSessionConfirm'))) return
    try {
      await requestAnonymousDeletion()
      await signOut(auth())
      void navigate('/', { replace: true })
      toast(t('settings.deleteSessionDone'), 'success')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('permission-denied')) {
        toast(t('settings.deleteSessionRegistered'), 'error')
      } else {
        toast(t('settings.deleteSessionFailed'), 'error')
      }
    }
  }, [navigate, t, toast, user])

  const isBlocked = typeof Notification !== 'undefined' && Notification.permission === 'denied'

  const handlePushToggle = async (next: boolean) => {
    if (!next) {
      await disable()
      return
    }
    const isAllowed = await requestPermission()
    if (!isAllowed) toast(t('settings.pushFailed'), 'error')
  }

  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-12">
        <header
          className="sticky top-0 z-nav flex items-center gap-2 bg-white px-4 pb-2"
          style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))' }}
        >
          <span className="-ml-2">
            <BackButton />
          </span>
          <h1 className="m-0 font-display text-[27px] font-extrabold leading-tight text-surface-900">
            {t('settings.title')}
          </h1>
        </header>

        <div className="grid grid-cols-1 gap-7 px-4 pt-3">
          <Section title={t('language.heading')}>
            <div className="py-3">
              <LanguagePicker />
            </div>
          </Section>

          <Section title={t('settings.notifications')}>
            <SwitchRow
              label={t('settings.push')}
              {...(isBlocked ? { hint: t('settings.pushBlocked') } : {})}
              isOn={enabled}
              isDisabled={isBlocked}
              onChange={(next) => {
                void handlePushToggle(next)
              }}
            />
            <SwitchRow
              label={t('settings.alertSounds')}
              isOn={alertSounds}
              onChange={handleAlertSoundsToggle}
            />
          </Section>

          <Section title={t('settings.phone')}>
            <SwitchRow
              label={t('settings.autoLocation')}
              isOn={autoLocation}
              onChange={handleAutoLocationToggle}
            />
            <SwitchRow
              label={t('settings.offlineCache')}
              isOn={offlineMode}
              onChange={handleOfflineToggle}
            />
            {window.deferredInstallPrompt ? (
              <button
                type="button"
                className={ROW_CLASS}
                onClick={() => {
                  void window.deferredInstallPrompt?.prompt()
                }}
              >
                {t('settings.install')}
              </button>
            ) : null}
          </Section>

          <Section title={t('settings.account')}>
            {user && !user.isAnonymous ? (
              <button type="button" className={ROW_CLASS} onClick={() => void handleDataExport()}>
                {t('settings.export')}
                <span className="block text-sm font-normal text-surface-700">
                  {t('settings.exportHint')}
                </span>
              </button>
            ) : null}
            <a
              href="https://bantayog.alert/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className={ROW_CLASS}
            >
              {t('settings.privacyPolicy')}
            </a>
            {user ? (
              <button
                type="button"
                className={ROW_CLASS}
                onClick={() => {
                  void signOut(auth()).then(() => void navigate('/'))
                }}
              >
                {t('settings.signOut')}
              </button>
            ) : null}
            {user?.isAnonymous ? (
              <button
                type="button"
                className={`${ROW_CLASS} text-danger-600`}
                onClick={() => {
                  void handleDeleteSessionData()
                }}
              >
                {t('settings.deleteSession')}
              </button>
            ) : null}
            <DeleteAccountFlow onGoodbye={() => void navigate('/goodbye')} />
          </Section>
        </div>
      </div>
    </main>
  )
}
