import { createHash } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'

export const hashSecret = (secret: string) => createHash('sha256').update(secret).digest('hex')

/**
 * Most people report without an account, so the secret on their phone is what
 * shows that a report is theirs.
 */
export async function reportIdFor(
  db: Firestore,
  { publicRef, secret }: { publicRef: string; secret: string },
): Promise<string> {
  const lookup = (await db.collection('report_lookup').doc(publicRef).get()).data() as
    | { reportId: string; tokenHash: string; expiresAt: number }
    | undefined
  if (!lookup) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Unknown reference.')
  if (lookup.expiresAt < Date.now()) {
    throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Reference expired.')
  }
  if (hashSecret(secret) !== lookup.tokenHash) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Secret mismatch.')
  }
  return lookup.reportId
}
