import { skyForHour } from '@bantayog/shared-ui/sky'
import { useState, useEffect, useCallback, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

// fallow-ignore-file security-sink
import { onAuthStateChanged, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { BackButton } from '../components/BackButton.js'
import { BarangaySelect } from '../components/BarangaySelect.js'
import { TownSelect } from '../components/TownSelect.js'
import { setHomeTown, useHomeTown } from '../hooks/useHomeTown.js'
import { SceneHeader } from '../components/SceneHeader.js'
import { Toggle } from '../components/Toggle.js'
import { DeleteAccountFlow } from '../components/DeleteAccountFlow.js'
import { useToast } from '../hooks/useToast.js'
import { useFcmToken } from '../hooks/useFcmToken.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { LanguagePicker } from '../components/LanguagePicker.js'
import { auth, hasFirebaseConfig } from '../services/firebase.js'
import { requestDataExport } from '../services/callables.js'
import { deleteGuestAndSignOut } from '../services/erasure.js'
import {
  getAlertSoundsEnabled,
  getAutoLocationEnabled,
  SETTINGS_KEYS,
} from '../lib/userSettings.js'

const ROW_CLASS =
  'block min-h-14 w-full border-0 bg-transparent px-0 py-3.5 text-left text-base font-bold leading-snug text-surface-900 no-underline'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="m-0 font-display text-xl font-extrabold leading-tight text-surface-900">
        {title}
      </h2>
      <div className="divide-y divide-surface-200">{children}</div>
    </section>
  )
}

function SwitchRow({
  label,
  isOn,
  onChange,
}: {
  label: string
  isOn: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 py-1">
      <span className="text-base font-bold leading-snug text-surface-900">{label}</span>
      <Toggle checked={isOn} onChange={onChange} label={label} />
    </div>
  )
}

/** Warnings name towns and barangays. This says which ones are meant for them. */
function WhereYouAre() {
  const { t } = useLanguage()
  const townId = useHomeTown()
  return (
    <Section title={t('settings.where')}>
      <div className="py-3">
        <p className="m-0 text-[0.9375rem] leading-snug text-surface-900">
          {t('settings.whereWhy')}
        </p>
        <TownSelect
          townId={townId ?? ''}
          onChange={setHomeTown}
          label={t('home.town.label')}
          isLarge
        />
        <BarangaySelect className="mt-3" />
      </div>
    </Section>
  )
}

const UNBLOCK_STEPS = ['settings.pushStep1', 'settings.pushStep2', 'settings.pushStep3'] as const

/** The app cannot ask again once the phone says no: only the person can undo it. */
function BlockedAlerts() {
  const { t } = useLanguage()
  return (
    <div className="py-3 text-surface-900">
      <p className="m-0 text-base font-bold leading-snug">{t('settings.push')}</p>
      <p className="m-0 text-[0.9375rem] leading-snug">{t('settings.pushBlocked')}</p>
      <details className="group mt-2">
        <summary className="btn btn--secondary btn--full list-none [&::-webkit-details-marker]:hidden">
          {t('settings.pushHow')}
        </summary>
        <ol className="m-0 mt-3 grid list-none grid-cols-1 gap-3 p-0">
          {UNBLOCK_STEPS.map((step, index) => (
            <li key={step} className="flex items-center gap-3 text-base leading-snug">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFC93C] font-display text-lg font-extrabold"
              >
                {index + 1}
              </span>
              {t(step)}
            </li>
          ))}
        </ol>
      </details>
    </div>
  )
}

export function SettingsPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { language, t } = useLanguage()
  const { enabled, requestPermission, disable } = useFcmToken()
  const [user, setUser] = useState<User | null>(null)
  const [alertSounds, setAlertSounds] = useState(getAlertSoundsEnabled)
  const [autoLocation, setAutoLocation] = useState(getAutoLocationEnabled)

  useEffect(() => {
    if (!hasFirebaseConfig()) return
    return onAuthStateChanged(auth(), (u) => {
      setUser(u)
    })
  }, [])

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
      const isDone = await deleteGuestAndSignOut()
      void navigate(isDone ? '/' : '/goodbye', { replace: true })
      if (isDone) toast(t('settings.deleteSessionDone'), 'success')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      if (msg.includes('permission-denied')) {
        toast(t('settings.deleteSessionRegistered'), 'error')
      } else {
        toast(t('settings.deleteSessionFailed'), 'error')
      }
    }
  }, [navigate, t, toast, user])

  const isRegistered = user !== null && !user.isAnonymous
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
        <SceneHeader
          title={t('settings.title')}
          sky={skyForHour(new Date().getHours())}
          mood="happy"
          isCompact
          controls={<BackButton />}
        />

        <div className="grid grid-cols-1 gap-7 px-4 pt-5">
          <Section title={t('language.heading')}>
            <div className="py-3">
              <LanguagePicker />
            </div>
          </Section>

          <WhereYouAre />

          <Section title={t('settings.notifications')}>
            {isBlocked ? (
              <BlockedAlerts />
            ) : (
              <SwitchRow
                label={t('settings.push')}
                isOn={enabled}
                onChange={(next) => {
                  void handlePushToggle(next)
                }}
              />
            )}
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
            <p className="m-0 py-3.5 text-[0.9375rem] leading-snug text-surface-700">
              {t('settings.offlineNote')}
            </p>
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
            {isRegistered ? (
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
            {isRegistered ? (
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
            {isRegistered ? (
              <DeleteAccountFlow onGoodbye={() => void navigate('/goodbye')} />
            ) : null}
          </Section>
        </div>
      </div>
    </main>
  )
}
