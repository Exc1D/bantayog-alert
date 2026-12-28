import { FieldValue, type Firestore, type WriteBatch } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { getDefaultBucketName } from '../../admin-init.js'
import { ADMIN_ROLES, coversTown, type AdminClaims } from '../dispatches/dispatch-scope.js'
import { adminCallable, type AdminDeps } from '../shared/admin-callable.js'

/**
 * What a responder shows the office. It is kept away from the photos of callers:
 * those can become public with the report, and a photo from the scene can show
 * someone hurt. No app can open this folder. Only the server gives a photo out.
 */
export interface TeamPhotoClaim {
  /** The record that every office with this person already watches. */
  holder: { collection: 'dispatches' | 'responders'; id: string }
  agencyId: string
}

/** Everything of one report is under one folder, so it can be erased with it. */
export const teamPhotoFolder = (reportId: string) => `team_media/${reportId}/`

const photos = (db: Firestore) => db.collection('team_photos')

interface TeamPhoto extends TeamPhotoClaim {
  uploadId: string
  reportId: string
  municipalityId: string
  responderUid: string
  storagePath: string
  mimeType: string
  at: number
}

/** It has arrived and is clean. Says so where the offices are looking. */
export function writeTeamPhoto(batch: WriteBatch, db: Firestore, photo: TeamPhoto): void {
  const { uploadId, holder, reportId, at, ...rest } = photo
  batch.set(photos(db).doc(uploadId), { ...rest, reportId, at, schemaVersion: 1 })
  batch.update(db.collection(holder.collection).doc(holder.id), {
    photos: FieldValue.arrayUnion({ id: uploadId, reportId, at }),
  })
}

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
  const photo = (await photos(db).doc(photoId).get()).data()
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

/** With the report, also when only one person asked to be forgotten: it can show them. */
export async function forgetTeamPhotos(db: Firestore, reportId: string): Promise<void> {
  const taken = await photos(db).where('reportId', '==', reportId).get()
  await Promise.all(taken.docs.map((one) => one.ref.delete()))
}
