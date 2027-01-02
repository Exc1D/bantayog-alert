/**
 * A sign-in without an account is cleaned up after a month without use. What it left
 * behind must still be deleted, or the request refused, so that is no reason to stop.
 */
export async function evenIfGone(change: Promise<unknown>): Promise<void> {
  try {
    await change
  } catch (err: unknown) {
    if ((err as { code?: unknown } | null)?.code !== 'auth/user-not-found') throw err
  }
}
