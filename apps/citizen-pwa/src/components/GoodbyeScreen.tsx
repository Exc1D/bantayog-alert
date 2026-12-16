import { useLanguage } from '../hooks/useLanguage.js'

export function GoodbyeScreen() {
  const { language, t } = useLanguage()
  return (
    <main
      lang={language}
      style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: '2rem' }}
    >
      <div style={{ textAlign: 'center', maxWidth: '360px' }}>
        <h1>{t('account.goodbyeTitle')}</h1>
        <p>{t('account.goodbyeBody')}</p>
      </div>
    </main>
  )
}
