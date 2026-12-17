import type { MessageKey } from './translations.js'

// Firebase auth errors carry codes like 'auth/invalid-phone-number'; their
// messages ("Firebase: Error (auth/...)") are for developers, never citizens.
const AUTH_ERROR_KEYS: Record<string, MessageKey> = {
  'auth/invalid-phone-number': 'authError.invalidPhone',
  'auth/too-many-requests': 'authError.tooMany',
  'auth/network-request-failed': 'authError.network',
  'auth/invalid-verification-code': 'authError.invalidCode',
  'auth/code-expired': 'authError.codeExpired',
  'auth/missing-verification-code': 'authError.missingCode',
  'auth/missing-verification-id': 'authError.sessionExpired',
  'auth/credential-already-in-use': 'authError.numberInUse',
  'auth/provider-already-linked': 'authError.alreadyLinked',
}

/** The message to show for a failed auth step; `fallback` covers non-auth failures. */
export function authErrorKey(error: unknown, fallback: MessageKey): MessageKey {
  const code =
    error instanceof Error ? ((error as { code?: unknown }).code as string | undefined) : undefined
  if (typeof code !== 'string' || !code.startsWith('auth/')) return fallback
  return AUTH_ERROR_KEYS[code] ?? 'authError.generic'
}
