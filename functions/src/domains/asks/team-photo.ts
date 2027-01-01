import type { Firestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { getDefaultBucketName } from '../../admin-init.js'
import { ADMIN_ROLES, coversTown, type AdminClaims } from '../dispatches/dispatch-scope.js'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'
import { teamPhotos } from './team-photo-store.js'

/** Their own agency, or whoever runs the incident it was taken at. */
const maySee = (claims: AdminClaims, photo: FirebaseFirestore.DocumentData) =>
  claims.role === 'agency_admin'
    ? Boolean(claims.agencyId) && photo.agencyId === claims.agencyId
    : coversTown(claims, photo.municipalityId)

const schema = z.object({ photoId: z.uuid() }).strict()

interface Files {
  read: (path: string) => Promise<Buffer>
}

/** The photo itself, and no link: a link can be passed on, and opens for anybody. */
export async function teamPhotoCore(
  db: Firestore,
  { photoId, actor }: AdminDeps<z.infer<typeof schema>>,
  files: Files,
): Promise<{ mimeType: string; data: string }> {
  const photo = (await teamPhotos(db).doc(photoId).get()).data()
  if (!photo) throw new BantayogError(BantayogErrorCode.NOT_FOUND, 'Photo not found')
  if (!maySee(actor.claims, photo)) {
    throw new BantayogError(BantayogErrorCode.FORBIDDEN, 'Not your incident')
  }
  const file = await files.read(photo.storagePath as string)
  return { mimeType: photo.mimeType as string, data: file.toString('base64') }
}

export const teamPhoto = adminCallable({
  name: 'teamPhoto',
  roles: ADMIN_ROLES,
  schema,
  core: (db, deps) =>
    teamPhotoCore(db, deps, {
      read: async (path) =>
        (await getStorage().bucket(getDefaultBucketName()).file(path).download())[0],
    }),
})
