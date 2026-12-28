import { FieldValue, type Firestore, type WriteBatch } from 'firebase-admin/firestore'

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

export const teamPhotos = (db: Firestore) => db.collection('team_photos')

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
  batch.set(teamPhotos(db).doc(uploadId), { ...rest, reportId, at, schemaVersion: 1 })
  batch.update(db.collection(holder.collection).doc(holder.id), {
    photos: FieldValue.arrayUnion({ id: uploadId, reportId, at }),
  })
}

/** With the report, also when only one person asked to be forgotten: it can show them. */
export async function forgetTeamPhotos(db: Firestore, reportId: string): Promise<void> {
  const taken = await teamPhotos(db).where('reportId', '==', reportId).get()
  await Promise.all(taken.docs.map((one) => one.ref.delete()))
}
