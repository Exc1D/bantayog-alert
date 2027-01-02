import { Share2 } from 'lucide-react'
import { useLanguage } from '../../hooks/useLanguage.js'
import { useToast } from '../../hooks/useToast.js'
import { shareText } from '../../lib/share-text.js'
import { ACTION_CLASS } from './action-class.js'

export function ShareButton({ words }: { words: string }) {
  const { t } = useLanguage()
  const { toast } = useToast()

  async function share(): Promise<void> {
    const result = await shareText(words)
    if (result === 'copied') toast(t('secret.copied'), 'success')
    if (result === 'failed') toast(t('feed.notice.reportFailed'), 'error')
  }

  return (
    <button type="button" onClick={() => void share()} className={ACTION_CLASS}>
      <Share2 size={20} aria-hidden="true" />
      {t('feed.share')}
    </button>
  )
}
