import { useState } from 'react'
import { httpsCallable } from 'firebase/functions'
import { compressImage } from '@bantayog/shared-ui/image-compress'
import { functions } from '../app/firebase'

// fallow-ignore-file security-sink

async function sha256Hex(file: Blob): Promise<string> {
  const buffer = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  const bytes = new Uint8Array(digest)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/** What requestUploadUrl accepts. */
const SENDABLE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // 10 MB

export function useRequestUploadUrl() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | undefined>()

  /** Uploads under uploadId, the ID the witness report already named. */
  async function upload(file: File, uploadId: string): Promise<string | undefined> {
    setLoading(true)
    setError(undefined)
    // A camera photo is often 4–10 MB; shrunk to about 0.5 MB it gets through a
    // congested network. This also turns HEIC, which the server refuses, into JPEG.
    // The type check is UX only: the callable enforces the real restriction.
    const photo = await compressImage(file).catch(() => undefined)
    if (!photo || !SENDABLE_TYPES.includes(photo.type)) {
      setError(
        new Error(
          'Cannot send this photo format. Take the photo with the camera, or choose a JPEG or PNG.',
        ),
      )
      setLoading(false)
      return undefined
    }
    if (photo.size > MAX_UPLOAD_BYTES) {
      const err = new Error(
        `File too large: ${(photo.size / 1024 / 1024).toFixed(1)} MB. Max: ${(MAX_UPLOAD_BYTES / 1024 / 1024).toFixed(0)} MB`,
      )
      setError(err)
      setLoading(false)
      return undefined
    }
    try {
      const sha256 = await sha256Hex(photo)
      const fn = httpsCallable<
        { mimeType: string; sizeBytes: number; sha256: string; uploadId: string },
        { uploadUrl: string; uploadId: string; storagePath: string; expiresAt: number }
      >(functions, 'requestUploadUrl')
      const result = await fn({
        mimeType: photo.type,
        sizeBytes: photo.size,
        sha256,
        uploadId,
      })
      const { uploadUrl } = result.data

      const response = await fetch(uploadUrl, {
        method: 'PUT',
        body: photo,
        headers: { 'Content-Type': photo.type },
      })

      if (!response.ok) {
        throw new Error(`Upload failed: ${String(response.status)} ${response.statusText}`)
      }

      return uploadId
    } catch (err: unknown) {
      const normalized = err instanceof Error ? err : new Error(String(err))
      console.error('[useRequestUploadUrl] upload failed:', normalized)
      setError(normalized)
      throw normalized
    } finally {
      setLoading(false)
    }
  }

  return { upload, loading, error }
}
