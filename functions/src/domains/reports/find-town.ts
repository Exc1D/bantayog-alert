import type { Firestore } from 'firebase-admin/firestore'
import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'

/**
 * A town of the province is known without its record. Somebody who forgot to set up a
 * town must not be the reason that a call for help from there is refused.
 */
export async function findTown(db: Firestore, id: string): Promise<{ label: string } | null> {
  const known = CAMARINES_NORTE_MUNICIPALITIES.find((town) => town.id === id)
  const snapshot = await db.collection('municipalities').doc(id).get()
  const label: unknown = snapshot.data()?.label
  if (typeof label === 'string') return { label }
  if (known) return { label: known.label }
  return snapshot.exists ? { label: id } : null
}
