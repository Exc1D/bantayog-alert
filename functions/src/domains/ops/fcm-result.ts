import type { FcmSendResult } from './fcm-send.js'

export type FcmResult = 'sent' | 'no_token' | 'network_error' | 'sent_with_invalid_tokens'

/** What a send came to, in the one word that is stored and shown to the office. */
export function mapFcmResult(fcm: FcmSendResult): FcmResult {
  if (fcm.warnings.includes('fcm_no_token')) return 'no_token'
  if (fcm.warnings.includes('fcm_network_error')) return 'network_error'
  if (fcm.warnings.length > 0) return 'sent_with_invalid_tokens'
  return 'sent'
}
