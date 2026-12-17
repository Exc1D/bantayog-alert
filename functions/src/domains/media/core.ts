import sharp from 'sharp'
import { fileTypeFromBuffer } from 'file-type'
import { logDimension } from '@bantayog/shared-validators'
import { isSafeId, stagedMediaPath } from './attach.js'

const log = logDimension('onMediaFinalize')

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp'])

export interface StagedMedia {
  uploadId: string
  ownerUid: string
  bucket: string
  storagePath: string
  strippedAt: number
  mimeType: string
}

export interface OnMediaFinalizeInput {
  bucket: { file(name: string): FileHandle }
  bucketName: string
  objectName: string
  now?: () => number
  writePending: (doc: StagedMedia) => Promise<void>
}

export interface OnMediaFinalizeResult {
  status: 'accepted' | 'ignored' | 'rejected_mime' | 'rejected_path'
}

/** requestUploadUrl signs pending/{uid}/{uploadId}; anything else is not ours. */
function parseUploadPath(objectName: string): { ownerUid: string; uploadId: string } | null {
  const [prefix, ownerUid, uploadId, ...rest] = objectName.split('/')
  if (prefix !== 'pending' || rest.length > 0) return null
  if (!ownerUid || !uploadId || !isSafeId(ownerUid) || !isSafeId(uploadId)) return null
  return { ownerUid, uploadId }
}

export async function onMediaFinalizeCore(
  input: OnMediaFinalizeInput,
): Promise<OnMediaFinalizeResult> {
  // Only fresh uploads. The cleaned copy is written to staged/, so writing it
  // does not fire this trigger into a loop.
  if (!input.objectName.startsWith('pending/')) {
    return { status: 'ignored' }
  }
  const file = input.bucket.file(input.objectName)
  const upload = parseUploadPath(input.objectName)
  if (!upload) {
    await file.delete()
    log({
      severity: 'WARNING',
      code: 'MEDIA_REJECTED_PATH',
      message: `Deleted upload at an unexpected path: ${input.objectName}`,
    })
    return { status: 'rejected_path' }
  }
  // download() without options returns [Buffer] per FileHandle contract
  const downloadResult = await file.download()
  if (!downloadResult) throw new Error('download returned undefined')
  // downloadResult is [Buffer] here — destructure to get the buffer
  const buf = downloadResult[0]

  // Guard against memory exhaustion: reject uploads larger than 50MB
  const MAX_SIZE = 50 * 1024 * 1024
  if (buf.length > MAX_SIZE) {
    await file.delete()
    log({
      severity: 'WARNING',
      code: 'MEDIA_REJECTED_SIZE',
      message: `Deleted oversized upload (${String(buf.length)} bytes): ${input.objectName}`,
    })
    return { status: 'rejected_mime' }
  }

  const ft = await fileTypeFromBuffer(buf)
  if (!ft || !ALLOWED.has(ft.mime)) {
    await file.delete()
    log({
      severity: 'WARNING',
      code: 'MEDIA_REJECTED_MIME',
      message: `Deleted non-image: ${input.objectName}`,
    })
    return { status: 'rejected_mime' }
  }
  let cleaned: Buffer
  try {
    // rotate() alone strips EXIF/IPTC all by itself in libvips/sharp.
    // No need for withMetadata(false) — that actually re-enables metadata
    // in some sharp/libvips version combinations, defeating the strip.
    cleaned = await sharp(buf).rotate().toBuffer()
  } catch (err: unknown) {
    await file.delete()
    log({
      severity: 'WARNING',
      code: 'MEDIA_REJECTED_CORRUPT',
      message: `Deleted corrupt image: ${input.objectName}`,
      data: { error: String(err) },
    })
    return { status: 'rejected_mime' }
  }
  const storagePath = stagedMediaPath(upload.ownerUid, upload.uploadId)
  await input.bucket.file(storagePath).save(cleaned, {
    resumable: false,
    contentType: ft.mime,
    metadata: { cacheControl: 'private, no-transform' },
  })
  // The original still carries EXIF, GPS included.
  await file.delete()
  await input.writePending({
    uploadId: upload.uploadId,
    ownerUid: upload.ownerUid,
    bucket: input.bucketName,
    storagePath,
    strippedAt: input.now ? input.now() : Date.now(),
    mimeType: ft.mime,
  })
  return { status: 'accepted' }
}

export interface FileHandle {
  download(options?: { destination: string }): Promise<[Buffer] | undefined>
  save(
    buf: Buffer,
    opts: { resumable: boolean; contentType: string; metadata: Record<string, string> },
  ): Promise<void>
  delete(): Promise<void>
}
