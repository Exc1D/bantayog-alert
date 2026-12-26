import { useEffect } from 'react'
import { OUTBOX_SENT_EVENT } from '../services/citizen-outbox.js'
import { useLanguage } from './useLanguage.js'
import { useToast } from './useToast.js'

/**
 * Tells the citizen when a report they queued offline reaches the MDRRMO.
 * Silent on /report: the submission screen already shows its own success.
 */
export function useOutboxSentToast(): void {
  const { toast } = useToast()
  const { t } = useLanguage()

  useEffect(() => {
    const onSent = (event: Event) => {
      if (window.location.pathname.startsWith('/report')) return
      const publicRef = event instanceof CustomEvent ? String(event.detail) : ''
      toast(t('toast.outboxSent', { ref: publicRef.toUpperCase() }), 'success')
    }
    window.addEventListener(OUTBOX_SENT_EVENT, onSent)
    return () => {
      window.removeEventListener(OUTBOX_SENT_EVENT, onSent)
    }
  }, [toast, t])
}
