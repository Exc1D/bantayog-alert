import { skyForHour } from '@bantayog/shared-ui/sky'
import { Link } from 'react-router-dom'
import { useLanguage } from '../hooks/useLanguage.js'
import { SceneHeader } from './SceneHeader.js'

export function GoodbyeScreen() {
  const { language, t } = useLanguage()
  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-10">
        <SceneHeader
          title={t('account.goodbyeTitle')}
          sky={skyForHour(new Date().getHours())}
          mood="alert"
        >
          <p className="mt-1">{t('account.goodbyeBody')}</p>
        </SceneHeader>
        <div className="px-4 pt-5">
          <Link to="/" className="btn btn--primary btn--full no-underline">
            {t('common.goHome')}
          </Link>
        </div>
      </div>
    </main>
  )
}
