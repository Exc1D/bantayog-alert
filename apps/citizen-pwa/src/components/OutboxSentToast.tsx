import { useEffect } from 'react'
import { OUTBOX_SENT_EVENT } from '../services/citizen-outbox'
import { useToast } from '../hooks/useToast'
import { Toast } from './Toast'

/**
 * Tells the citizen when a report they queued offline reaches the MDRRMO.
 * Silent on /report: the submission screen already shows its own success.
 */
export function OutboxSentToast() {
  const { show, message, type, toast } = useToast()

  useEffect(() => {
    const onSent = (event: Event) => {
      if (window.location.pathname.startsWith('/report')) return
      const publicRef = event instanceof CustomEvent ? String(event.detail) : ''
      toast(
        `Your saved report ${publicRef.toUpperCase()} was delivered. Naipadala na ang ulat.`,
        'success',
      )
    }
    window.addEventListener(OUTBOX_SENT_EVENT, onSent)
    return () => {
      window.removeEventListener(OUTBOX_SENT_EVENT, onSent)
    }
  }, [toast])

  return <Toast show={show} message={message} type={type} />
}
