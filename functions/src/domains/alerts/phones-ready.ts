import type { Firestore } from 'firebase-admin/firestore'
import { z } from 'zod'
import {
  BantayogError,
  BantayogErrorCode,
  CAMARINES_NORTE_MUNICIPALITIES,
} from '@bantayog/shared-validators'
import { PDRRMO, PROVINCIAL_SUPERADMIN } from '../../constants/roles.js'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'
import { topicOf } from './topics.js'

const schema = z.object({}).strict()

interface PhonesReady {
  /** How many phones ring for a warning in each town that this office may warn. */
  towns: Record<string, number>
  /** These ring for every town, because their owner did not say where they live. */
  anywhere: number
}

const count = async (db: Firestore, townId: string | undefined): Promise<number> => {
  const topics = [topicOf(townId, 'en'), topicOf(townId, 'fil')]
  return (await db.collection('phones').where('topic', 'in', topics).count().get()).data().count
}

/** A town with few of them has to warn people in another way, and should know that before. */
export async function phonesReadyCore(
  db: Firestore,
  { actor }: Pick<AdminDeps<object>, 'actor'>,
): Promise<PhonesReady> {
  const { role, municipalityId } = actor.claims
  const isProvince = role === PROVINCIAL_SUPERADMIN || role === PDRRMO
  const all = CAMARINES_NORTE_MUNICIPALITIES.map(({ id }) => id)
  const ids = all.filter((id) => isProvince || id === municipalityId)
  if (ids.length === 0) throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'No town')
  const [anywhere, ...counts] = await Promise.all([
    count(db, undefined),
    ...ids.map((id) => count(db, id)),
  ])
  return { towns: Object.fromEntries(ids.map((id, i) => [id, counts[i] ?? 0])), anywhere }
}

export const phonesReady = adminCallable({
  name: 'phonesReady',
  roles: ['municipal_admin', PROVINCIAL_SUPERADMIN, PDRRMO],
  schema,
  core: phonesReadyCore,
})
