import { z } from 'zod'

export const minAppVersionSchema = z.object({
  citizen: z.string().min(1),
  admin: z.string().min(1),
  responder: z.string().min(1),
  updatedAt: z.number().int().nonnegative(),
})

const SEMVER_RE = /^\d+\.\d+\.\d+$/

/**
 * Compare two dot-separated version strings (major.minor.patch).
 * Returns true if a < b.
 * Does NOT handle pre-release tags (e.g. 1.0.0-beta).
 * Invalid inputs log a warning and return false.
 */
export function semverLt(a: string, b: string): boolean {
  if (!SEMVER_RE.test(a) || !SEMVER_RE.test(b)) {
    console.warn(`[semverLt] Invalid semver input: "${a}" vs "${b}"`)
    // Not knowing is no proof. Only the version gates ask, and they lock people out.
    return false
  }
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x < y) return true
    if (x > y) return false
  }
  return false
}
