import type { DispatchEvent } from '../hooks/useDispatchLifecycle'

const EVENT_LABELS: Record<string, string> = {
  notification_attempted: 'FCM Sent',
  notification_delivered: 'Responder Notified',
  deadline_exceeded: 'Deadline Passed',
  escalation_attempted: 'Re-assigned',
  lease_stolen: 'Lease Override',
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'Dispatched',
  accepted: 'Accepted',
  acknowledged: 'Acknowledged',
  en_route: 'En Route',
  on_scene: 'On Scene',
  resolved: 'Resolved',
  declined: 'Declined',
  cancelled: 'Cancelled',
  superseded: 'Replaced by New Dispatch',
  unable_to_complete: 'Unable to Complete',
}

export function dispatchEventLabel(event: DispatchEvent): string {
  if (event.type === 'status_changed') {
    return STATUS_LABELS[String(event.to)] ?? 'Status Changed'
  }
  return EVENT_LABELS[event.type] ?? event.type
}
