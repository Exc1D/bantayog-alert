import { draftStore } from './draft-store'
import { ensureSignedIn } from './firebase'
import { requestUploadUrl, submitCitizenReport } from './callables'
import { saveReport } from './localForageReports'
import { createOutbox } from './outbox'

/** Fired on window after any queued report reaches the server. detail = publicRef. */
export const OUTBOX_SENT_EVENT = 'bantayog:outbox-sent'

async function uploadPhoto(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  const sha256 = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  const { uploadUrl, uploadId } = await requestUploadUrl({
    mimeType: blob.type || 'image/jpeg',
    sizeBytes: blob.size,
    sha256,
  })
  const res = await fetch(uploadUrl, { method: 'PUT', body: blob })
  if (!res.ok) throw new Error(`photo upload failed: ${String(res.status)}`)
  return uploadId
}

export const citizenOutbox = createOutbox({
  store: draftStore,
  ensureSignedIn,
  submitCitizenReport,
  uploadPhoto,
  saveReport,
  onSent: (publicRef) => {
    window.dispatchEvent(new Event('bantayog:report-saved'))
    window.dispatchEvent(new CustomEvent(OUTBOX_SENT_EVENT, { detail: publicRef }))
  },
})
