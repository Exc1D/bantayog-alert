import { useLanguage } from '../hooks/useLanguage.js'

export function GoodbyeScreen() {
  const { t } = useLanguage()
  return (
    <main style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh', padding: '2rem' }}>
      <div style={{ textAlign: 'center', maxWidth: '360px' }}>
        <h1>{t('account.goodbyeTitle')}</h1>
        <p>{t('account.goodbyeBody')}</p>
      </div>
    </main>
  )
}
