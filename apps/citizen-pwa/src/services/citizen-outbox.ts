import { draftStore } from './draft-store'
import { ensureSignedIn } from './firebase'
import { requestUploadUrl, submitCitizenReport } from './callables'
import { saveReport } from './localForageReports'
import { createOutbox, TransientSendError } from './outbox'

const PHOTO_UPLOAD_TIMEOUT_MS = 60_000

/** Fired on window after any queued report reaches the server. detail = publicRef. */
export const OUTBOX_SENT_EVENT = 'bantayog:outbox-sent'

async function uploadPhoto(blob: Blob, uploadId: string): Promise<void> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  const sha256 = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  // Signed for the upload ID the report already named, so a retry after the
  // 60-second URL expired still lands on the same photo.
  const { uploadUrl } = await requestUploadUrl({
    mimeType: blob.type || 'image/jpeg',
    sizeBytes: blob.size,
    sha256,
    uploadId,
  })
  let res: Response
  try {
    // A stalled upload would hold the drain forever; give up and retry later.
    res = await fetch(uploadUrl, {
      method: 'PUT',
      body: blob,
      signal: AbortSignal.timeout(PHOTO_UPLOAD_TIMEOUT_MS),
    })
  } catch (err: unknown) {
    throw new TransientSendError(
      `photo upload: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (res.status >= 500 || res.status === 408 || res.status === 429) {
    throw new TransientSendError(`photo upload: ${String(res.status)}`)
  }
  if (!res.ok) throw new Error(`photo upload failed: ${String(res.status)}`)
}

export const citizenOutbox = createOutbox({
  store: draftStore,
  ensureSignedIn,
  submitCitizenReport,
  newUploadId: () => crypto.randomUUID(),
  uploadPhoto,
  saveReport,
  // Web Locks are in every browser we support; fall back to no lock if absent.
  withLock: (name, run) => ('locks' in navigator ? navigator.locks.request(name, run) : run()),
  onSent: (publicRef) => {
    window.dispatchEvent(new Event('bantayog:report-saved'))
    window.dispatchEvent(new CustomEvent(OUTBOX_SENT_EVENT, { detail: publicRef }))
  },
})
