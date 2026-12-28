import { useState } from 'react'
import { httpsCallable } from 'firebase/functions'
import { compressImage } from '@bantayog/shared-ui/image-compress'
import { functions } from '../app/firebase'

// fallow-ignore-file security-sink

async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function upload(file: File, uploadId: string): Promise<void> {
  // From 4–10 MB to about 0.5: that gets through a busy network. It also turns
  // HEIC, which the server refuses, into JPEG.
  const photo = await compressImage(file)
  const ask = httpsCallable<object, { uploadUrl: string }>(functions, 'requestUploadUrl')
  const { data } = await ask({
    ...{ mimeType: photo.type, sizeBytes: photo.size, uploadId },
    sha256: await sha256Hex(photo),
  })
  const response = await fetch(data.uploadUrl, {
    ...{ method: 'PUT', body: photo, headers: { 'Content-Type': photo.type } },
  })
  if (!response.ok) throw new Error(`upload failed: ${String(response.status)}`)
}

/**
 * One photo for a report. The report names its uploadId and goes first; the
 * server puts the photo with it whenever it lands.
 */
export function usePhoto() {
  const [photo, setPhoto] = useState<{ file: File; uploadId: string } | null>(null)
  const [state, setState] = useState<'none' | 'sending' | 'sent' | 'failed'>('none')

  function choose(file: File | undefined) {
    setPhoto(file ? { file, uploadId: crypto.randomUUID() } : null)
    setState('none')
  }
  async function send() {
    if (!photo) return
    setState('sending')
    try {
      await upload(photo.file, photo.uploadId)
      setState('sent')
    } catch (err) {
      console.error('[photo] not sent', err)
      setState('failed')
    }
  }
  return { photo, choose, send, state }
}
