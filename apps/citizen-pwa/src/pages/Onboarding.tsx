import { skyForHour } from '@bantayog/shared-ui/sky'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, Download, Megaphone, Phone, Truck } from 'lucide-react'
import { BarangaySelect } from '../components/BarangaySelect.js'
import { LanguagePicker } from '../components/LanguagePicker.js'
import { SceneHeader } from '../components/SceneHeader.js'
import { TownSelect } from '../components/TownSelect.js'
import { setHomeTown, useHomeTown } from '../hooks/useHomeTown.js'
import { useInstallPrompt } from '../hooks/useInstallPrompt.js'
import { useLanguage } from '../hooks/useLanguage.js'
import { useUIStore } from '../lib/store.js'
import type { StatusIcon } from '../utils/status-registry.js'
import type { MessageKey } from '../utils/translations.js'

const PROMISES: readonly { Icon: StatusIcon; color: string; titleKey: MessageKey }[] = [
  { Icon: Bell, color: '#6A4FD0', titleKey: 'onboarding.promise.watch' },
  { Icon: Megaphone, color: '#EE5A24', titleKey: 'onboarding.promise.report' },
  { Icon: Truck, color: '#1E7B34', titleKey: 'onboarding.promise.follow' },
]

function InstallCard() {
  const { canInstall, dismissInstallPrompt, platform, promptInstall } = useInstallPrompt({
    surface: 'onboarding',
  })
  const { t } = useLanguage()
  if (!canInstall) return null
  const isIos = platform === 'ios'
  return (
    <section className="rounded-3xl bg-surface-100 p-4 text-surface-900">
      <h2 className="m-0 font-display text-xl font-extrabold leading-tight">
        {t(isIos ? 'onboarding.install.iosTitle' : 'onboarding.install.title')}
      </h2>
      <p className="m-0 mt-1 text-[0.9375rem] leading-snug">
        {t(isIos ? 'onboarding.install.iosBody' : 'onboarding.install.body')}
      </p>
      <div className="mt-3 flex gap-2">
        {isIos ? null : (
          <button
            type="button"
            onClick={() => void promptInstall()}
            className="btn btn--primary flex-1"
            aria-label={t('onboarding.install.aria')}
          >
            <Download size={18} aria-hidden="true" />
            {t('onboarding.install.cta')}
          </button>
        )}
        <button
          type="button"
          onClick={dismissInstallPrompt}
          className="min-h-[52px] flex-1 border-0 bg-transparent text-base font-bold text-surface-900"
        >
          {t(isIos ? 'onboarding.install.gotIt' : 'onboarding.install.notNow')}
        </button>
      </div>
    </section>
  )
}

/** One screen: say hello, pick a town, go. Help is reachable from the first second. */
export function Onboarding() {
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const townId = useHomeTown()
  const setHasCompletedOnboarding = useUIStore((s) => s.setHasCompletedOnboarding)

  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-8">
        <SceneHeader
          title={t('onboarding.hello')}
          sky={skyForHour(new Date().getHours())}
          mood="happy"
          controls={
            <>
              <LanguagePicker />
              <a
                href="tel:911"
                aria-label={t('fast.call911')}
                className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-danger-600 px-4 text-base font-bold text-white no-underline"
              >
                <Phone size={18} aria-hidden="true" />
                911
              </a>
            </>
          }
        >
          <p className="mt-1">{t('onboarding.whichTown')}</p>
          <TownSelect
            townId={townId ?? ''}
            onChange={setHomeTown}
            label={t('home.town.label')}
            isLarge
          />
          <BarangaySelect className="mt-3" />
          {townId ? <p className="mt-3 text-base leading-snug">{t('home.barangay.why')}</p> : null}
        </SceneHeader>

        <div className="grid grid-cols-1 gap-4 px-4 pt-5">
          {/* Once the town is chosen, the way on has to be in sight. */}
          {townId ? null : (
            <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0">
              {PROMISES.map(({ Icon, color, titleKey }) => (
                <li
                  key={titleKey}
                  className="flex items-center gap-3 text-base font-bold leading-snug text-surface-900"
                >
                  <span
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
                    style={{ backgroundColor: color }}
                  >
                    <Icon size={24} />
                  </span>
                  {t(titleKey)}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => {
              setHasCompletedOnboarding(true)
              void navigate('/', { replace: true })
            }}
            className="btn btn--primary btn--full"
          >
            {t(townId ? 'onboarding.start' : 'onboarding.startWithoutTown')}
          </button>
          <section aria-labelledby="need-help-now" className="border-t border-surface-200 pt-4">
            <h2 id="need-help-now" className="m-0 text-center text-base font-bold text-surface-900">
              {t('onboarding.emergency')}
            </h2>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <a href="tel:911" className="btn btn--red no-underline">
                <Phone size={18} aria-hidden="true" />
                911
              </a>
              <Link to="/report" className="btn btn--secondary no-underline">
                {t('onboarding.reportNow')}
              </Link>
            </div>
          </section>
          <InstallCard />
        </div>
      </div>
    </main>
  )
}
