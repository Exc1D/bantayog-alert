import { Link } from 'react-router-dom'
import { skyForHour } from '../components/HomeTab/TownScene.js'
import { SceneHeader } from '../components/SceneHeader.js'
import { useLanguage } from '../hooks/useLanguage.js'

export function NotFoundPage() {
  const { language, t } = useLanguage()
  return (
    <main id="main-content" lang={language} className="min-h-[100dvh] bg-white">
      <div className="mx-auto max-w-lg pb-10">
        <SceneHeader
          title={t('notFound.title')}
          sky={skyForHour(new Date().getHours())}
          mood="lost"
        >
          <p className="mt-1">{t('notFound.body')}</p>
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
