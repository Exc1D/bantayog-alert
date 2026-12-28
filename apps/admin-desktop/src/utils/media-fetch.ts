import { collection, getDocsFromServer, type Firestore } from 'firebase/firestore'
import { getDownloadURL, getStorage, ref } from 'firebase/storage'

export interface MediaItem {
  uploadId: string
  url: string
}

async function urlOf(storagePath: string): Promise<string | null> {
  try {
    return await getDownloadURL(ref(getStorage(), storagePath))
  } catch (err) {
    // Erased, or never fully sent. Anything else means that we do not know.
    if ((err as { code?: unknown } | null)?.code === 'storage/object-not-found') return null
    throw err
  }
}

/** Every photo of one report. Fails when it cannot tell whether there are any. */
export async function readPhotos(db: Firestore, reportId: string): Promise<MediaItem[]> {
  const media = await getDocsFromServer(collection(db, 'reports', reportId, 'media'))
  const photos = await Promise.all(
    media.docs.map(async (one) => {
      const { storagePath } = one.data()
      const url = typeof storagePath === 'string' ? await urlOf(storagePath) : null
      return url ? [{ uploadId: one.id, url }] : []
    }),
  )
  return photos.flat()
}
