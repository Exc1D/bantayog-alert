import { randomUUID } from 'node:crypto'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { getStorage } from 'firebase-admin/storage'
import { Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import { BantayogError, BantayogErrorCode } from '@bantayog/shared-validators'
import { bantayogErrorToHttps } from '../shared/https-error.js'
import { shouldEnforceAppCheck } from '../shared/app-check-config.js'
import { adminDb, getDefaultBucketName } from '../../admin-init.js'
import { enforceRateLimit } from '../shared/enforce-rate-limit.js'
import {
  getCitizenCallableCorsOrigins,
  getResponderCallableCorsOrigins,
} from '../shared/callable-config.js'

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_SIZE_BYTES = 10 * 1024 * 1024
const SIGNED_URL_TTL_MS = 60 * 1000 // 60 seconds — minimize interception window

const payloadSchema = z
  .object({
    mimeType: z.string(),
    sizeBytes: z.number().int().positive(),
    sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
    // The citizen app names the upload in its report before the photo is
    // sent, and re-signs the same ID when a retry outlives the URL. Always a
    // UUID, and the path stays under the caller's own uid.
    uploadId: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
      .optional(),
  })
  .strict()

export interface RequestUploadUrlInput {
  auth: { uid: string } | undefined
  data: unknown
  bucket: string
}

export interface RequestUploadUrlResult {
  uploadUrl: string
  uploadId: string
  storagePath: string
  expiresAt: number
}

export async function requestUploadUrlImpl(
  input: RequestUploadUrlInput,
): Promise<RequestUploadUrlResult> {
  if (!input.auth) {
    throw new BantayogError(
      BantayogErrorCode.UNAUTHORIZED,
      'Must be authenticated to request an upload URL.',
    )
  }

  const parsed = payloadSchema.safeParse(input.data)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }))
    throw new BantayogError(BantayogErrorCode.INVALID_ARGUMENT, 'Invalid upload request payload.', {
      errors: issues,
    })
  }

  const { mimeType, sizeBytes } = parsed.data

  if (!ALLOWED_MIME.has(mimeType)) {
    throw new BantayogError(
      BantayogErrorCode.INVALID_ARGUMENT,
      `MIME type '${mimeType}' is not allowed. Allowed: ${[...ALLOWED_MIME].join(', ')}`,
    )
  }

  if (sizeBytes > MAX_SIZE_BYTES) {
    throw new BantayogError(
      BantayogErrorCode.INVALID_ARGUMENT,
      `File size ${String(sizeBytes)} exceeds maximum ${String(MAX_SIZE_BYTES)} bytes.`,
    )
  }

  const storage = getStorage()
  const uploadId = parsed.data.uploadId ?? randomUUID()
  // Bind upload path to user UID to prevent cross-user access
  const storagePath = `pending/${input.auth.uid}/${uploadId}`
  const bucket = storage.bucket(input.bucket)
  const file = bucket.file(storagePath)

  const expiresAt = Date.now() + SIGNED_URL_TTL_MS
  const [uploadUrl] = await file.getSignedUrl({
    version: 'v4',
    action: 'write',
    expires: expiresAt,
  })

  return {
    uploadUrl,
    uploadId,
    storagePath,
    expiresAt,
  }
}

export const requestUploadUrl = onCall(
  {
    region: 'asia-southeast1',
    // Both apps send photos.
    cors: [...getCitizenCallableCorsOrigins(), ...getResponderCallableCorsOrigins()],
    enforceAppCheck: shouldEnforceAppCheck(),
    maxInstances: 10,
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in to request upload URL.')
    }
    await enforceRateLimit(adminDb, {
      key: `requestUploadUrl:${request.auth.uid}`,
      limit: 20,
      windowSeconds: 60,
      now: Timestamp.now(),
    })
    try {
      return await requestUploadUrlImpl({
        auth: request.auth,
        data: request.data,
        bucket: getDefaultBucketName(),
      })
    } catch (err: unknown) {
      if (err instanceof BantayogError) {
        throw bantayogErrorToHttps(err)
      }
      console.error('requestUploadUrl failed:', err)
      throw new HttpsError('internal', 'Failed to create upload URL.')
    }
  },
)
