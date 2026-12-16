import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

// fallow-ignore-file security-sink
import { ArrowLeft, AlertTriangle } from 'lucide-react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { Toggle } from '../components/Toggle.js'
import { DeleteAccountFlow } from '../components/DeleteAccountFlow.js'
import { useToast } from '../hooks/useToast.js'
import { useFcmToken } from '../hooks/useFcmToken.js'
import { Toast } from '../components/Toast.js'
import { useLanguage } from '../hooks/useLanguage.js'
import type { Language } from '../utils/translations.js'
import { auth, hasFirebaseConfig } from '../services/firebase.js'
import { requestAnonymousDeletion, requestDataExport } from '../services/callables.js'
import {
  getAlertSoundsEnabled,
  getAutoLocationEnabled,
  getOfflineModeEnabled,
  SETTINGS_KEYS,
} from '../lib/userSettings.js'

// Kept as data, not a sentence, so it reads in whichever language is chosen
// after the estimate came back.
type StorageInfo =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'usage'; used: string; total: string }

const LANGUAGE_OPTIONS: readonly { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'fil', label: 'Filipino' },
]

export function SettingsPage() {
  const navigate = useNavigate()
  const { show, message, type, toast } = useToast()
  const { language, setLanguage, t } = useLanguage()
  const { enabled, requestPermission, disable } = useFcmToken()
  const [user, setUser] = useState<User | null>(null)
  const [offlineMode, setOfflineMode] = useState(getOfflineModeEnabled)
  const [storageInfo, setStorageInfo] = useState<StorageInfo>({ kind: 'loading' })
  const [alertSounds, setAlertSounds] = useState(getAlertSoundsEnabled)
  const [autoLocation, setAutoLocation] = useState(getAutoLocationEnabled)

  useEffect(() => {
    if (!hasFirebaseConfig()) return
    return onAuthStateChanged(auth(), (u) => {
      setUser(u)
    })
  }, [])

  useEffect(() => {
    const hasStorage =
      typeof (navigator as { storage?: { estimate?: unknown } }).storage?.estimate === 'function'
    if (!hasStorage) {
      queueMicrotask(() => {
        setStorageInfo({ kind: 'unavailable' })
      })
      return
    }
    void navigator.storage
      .estimate()
      .then(({ usage, quota }) => {
        setStorageInfo({
          kind: 'usage',
          used: ((usage ?? 0) / (1024 * 1024)).toFixed(1),
          total: ((quota ?? 0) / (1024 * 1024)).toFixed(0),
        })
      })
      .catch(() => {
        setStorageInfo({ kind: 'unavailable' })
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

  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-[#f0f4f4]">
      {/* Back header */}
      <div className="flex items-center gap-3 px-4 py-4 border-b bg-white border-[#d5dedd]">
        <button
          type="button"
          onClick={() => {
            void navigate(-1)
          }}
          className="min-h-11 min-w-11 flex items-center justify-center border-none bg-transparent cursor-pointer"
          aria-label={t('common.back')}
        >
          <ArrowLeft size={20} className="text-[#25292a]" />
        </button>
        <h1 className="m-0 font-semibold text-lg text-[#25292a]">{t('settings.title')}</h1>
      </div>

      {/* Language: the heading is in both languages so either reader can find it */}
      <fieldset className="m-0 p-0 border-0">
        <legend className="text-xs font-semibold uppercase tracking-wider px-4 pt-6 pb-2 text-surface-600">
          {t('language.heading')}
        </legend>
        <div className="bg-white px-4 py-3 flex gap-2">
          {LANGUAGE_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`flex-1 min-h-11 flex items-center justify-center rounded-xl border-2 text-sm font-semibold cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${
                language === option.value
                  ? 'border-brand-600 bg-brand-50 text-brand-600'
                  : 'border-surface-200 text-[#25292a]'
              }`}
            >
              <input
                type="radio"
                name="language"
                value={option.value}
                checked={language === option.value}
                onChange={() => {
                  setLanguage(option.value)
                }}
                className="sr-only"
              />
              <span lang={option.value}>{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {/* Notifications section */}
      <p className="text-xs font-semibold uppercase tracking-wider px-4 pt-6 pb-2 text-surface-600">
        {t('settings.notifications')}
      </p>
      <div className="bg-white divide-y divide-[#f0f4f4]">
        <div className="px-4 py-1">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#25292a]">{t('settings.push')}</span>
            <Toggle
              checked={enabled}
              onChange={(next) => {
                void (async () => {
                  if (next) {
                    const success = await requestPermission()
                    if (!success) {
                      toast(t('settings.pushFailed'), 'error')
                    }
                  } else {
                    await disable()
                  }
                })()
              }}
              label={t('settings.push')}
              disabled={typeof Notification !== 'undefined' && Notification.permission === 'denied'}
            />
          </div>
          {typeof Notification !== 'undefined' && Notification.permission === 'denied' && (
            <p className="text-xs text-surface-500 pb-2">{t('settings.pushBlocked')}</p>
          )}
        </div>
        <div className="flex items-center justify-between px-4 py-1">
          <span className="text-sm font-medium text-[#25292a]">{t('settings.alertSounds')}</span>
          <Toggle
            checked={alertSounds}
            onChange={handleAlertSoundsToggle}
            label={t('settings.alertSounds')}
          />
        </div>
      </div>

      {/* Location section */}
      <p className="text-xs font-semibold uppercase tracking-wider px-4 pt-6 pb-2 text-surface-600">
        {t('settings.location')}
      </p>
      <div className="bg-white">
        <div className="flex items-center justify-between px-4 py-1">
          <span className="text-sm font-medium text-[#25292a]">{t('settings.autoLocation')}</span>
          <Toggle
            checked={autoLocation}
            onChange={handleAutoLocationToggle}
            label={t('settings.autoLocation')}
          />
        </div>
      </div>

      {/* Offline Mode section */}
      <p className="text-xs font-semibold uppercase tracking-wider px-4 pt-6 pb-2 text-surface-600">
        {t('settings.offline')}
      </p>
      <div className="bg-white">
        <div className="flex items-center justify-between px-4 py-1">
          <span className="text-sm font-medium text-[#25292a]">{t('settings.offlineCache')}</span>
          <Toggle
            checked={offlineMode}
            onChange={handleOfflineToggle}
            label={t('settings.offlineCache')}
          />
        </div>
      </div>

      {/* Storage section */}
      <p className="text-xs font-semibold uppercase tracking-wider px-4 pt-6 pb-2 text-surface-600">
        {t('settings.storage')}
      </p>
      <div className="bg-white">
        <div className="flex items-center justify-between px-4 py-4">
          <span className="text-sm font-medium text-[#25292a]">
            {storageInfo.kind === 'usage'
              ? t('settings.storageUsage', { used: storageInfo.used, total: storageInfo.total })
              : t(
                  storageInfo.kind === 'loading'
                    ? 'settings.storageLoading'
                    : 'settings.storageUnavailable',
                )}
          </span>
        </div>
      </div>

      {/* Account section */}
      <p className="text-xs font-semibold uppercase tracking-wider px-4 pt-6 pb-2 text-surface-600">
        {t('settings.account')}
      </p>
      <div className="bg-white divide-y divide-[#f0f4f4]">
        {user && !user.isAnonymous && (
          <div className="flex flex-col gap-1 px-4 pt-1 pb-3">
            <button
              type="button"
              onClick={() => void handleDataExport()}
              className="w-full min-h-11 flex items-center text-sm font-medium bg-transparent border-none p-0 cursor-pointer text-left text-[#25292a]"
            >
              {t('settings.export')}
            </button>
            <span className="text-xs text-surface-500">{t('settings.exportHint')}</span>
          </div>
        )}
        {window.deferredInstallPrompt && (
          <div className="flex items-center justify-between px-4 py-1">
            <button
              type="button"
              onClick={() => {
                void window.deferredInstallPrompt?.prompt()
              }}
              className="w-full min-h-11 flex items-center text-sm font-medium bg-transparent border-none p-0 cursor-pointer text-left text-[#25292a]"
            >
              {t('settings.install')}
            </button>
          </div>
        )}
        <div className="flex items-center justify-between px-4 py-1">
          <a
            href="https://bantayog.alert/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-11 flex items-center text-sm font-medium no-underline text-[#25292a]"
          >
            {t('settings.privacyPolicy')}
          </a>
        </div>
        {user && (
          <div className="flex items-center justify-between px-4 py-1">
            <button
              type="button"
              onClick={() => {
                void auth()
                  .signOut()
                  .then(() => void navigate('/'))
              }}
              className="w-full min-h-11 flex items-center text-sm font-medium bg-transparent border-none p-0 cursor-pointer text-left text-[#25292a]"
            >
              {t('settings.signOut')}
            </button>
          </div>
        )}
        {user?.isAnonymous && (
          <div className="flex items-center justify-between px-4 py-1">
            <button
              type="button"
              onClick={() => {
                void handleDeleteSessionData()
              }}
              className="w-full min-h-11 flex items-center text-sm font-medium bg-transparent border-none p-0 cursor-pointer text-left text-danger-500"
            >
              {t('settings.deleteSession')}
            </button>
          </div>
        )}
      </div>

      {/* Danger Zone section */}
      <p className="text-xs font-semibold uppercase tracking-wider px-4 pt-6 pb-2 text-surface-600">
        {t('settings.dangerZone')}
      </p>
      <div className="bg-white divide-y divide-[#f0f4f4]">
        <div className="flex items-center gap-2 px-4 py-1">
          <AlertTriangle size={16} className="text-[#dc2626]" />
          <DeleteAccountFlow onGoodbye={() => void navigate('/goodbye')} />
        </div>
      </div>

      <div className="pb-8" />

      <Toast show={show} message={message} type={type} />
    </main>
  )
}
