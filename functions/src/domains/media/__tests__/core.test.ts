import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest'
import sharp from 'sharp'
import { onMediaFinalizeCore, type FileHandle } from '../core.js'

interface FakeFile {
  download: Mock<FileHandle['download']>
  save: Mock<FileHandle['save']>
  delete: Mock<FileHandle['delete']>
}

let files: Map<string, FakeFile>

function fileNamed(name: string): FakeFile {
  let file = files.get(name)
  if (!file) {
    file = {
      download: vi.fn<FileHandle['download']>(),
      save: vi.fn<FileHandle['save']>().mockResolvedValue(undefined),
      delete: vi.fn<FileHandle['delete']>().mockResolvedValue(undefined),
    }
    files.set(name, file)
  }
  return file
}

function bucket() {
  return { file: vi.fn((name: string) => fileNamed(name)) }
}

const UPLOAD = 'pending/citizen-1/upload-1'
const STAGED = 'staged/citizen-1/upload-1'

beforeEach(() => {
  files = new Map()
})

async function redJpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 0, b: 0 } },
  })
    .jpeg()
    .withMetadata() // sharp adds EXIF metadata
    .toBuffer()
}

describe('onMediaFinalizeCore', () => {
  it('rejects and deletes a non-image upload', async () => {
    fileNamed(UPLOAD).download.mockResolvedValue([Buffer.from('%PDF-1.4\n', 'utf8')])
    const writePending = vi.fn()
    const result = await onMediaFinalizeCore({
      bucket: bucket(),
      bucketName: 'b',
      objectName: UPLOAD,
      writePending,
    })
    expect(result.status).toBe('rejected_mime')
    expect(fileNamed(UPLOAD).delete).toHaveBeenCalled()
    expect(writePending).not.toHaveBeenCalled()
  })

  it('stages the cleaned photo outside pending/ and records who uploaded it', async () => {
    fileNamed(UPLOAD).download.mockResolvedValue([await redJpeg()])
    const writePending = vi.fn()
    const result = await onMediaFinalizeCore({
      bucket: bucket(),
      bucketName: 'demo-bucket',
      objectName: UPLOAD,
      now: () => 1700000000000,
      writePending,
    })
    expect(result.status).toBe('accepted')
    // Saving back over the upload would fire this trigger again, forever.
    expect(fileNamed(UPLOAD).save).not.toHaveBeenCalled()
    expect(fileNamed(STAGED).save).toHaveBeenCalledTimes(1)
    // The original still carries EXIF (GPS); it must not outlive the clean copy.
    expect(fileNamed(UPLOAD).delete).toHaveBeenCalledTimes(1)
    expect(writePending).toHaveBeenCalledWith({
      uploadId: 'upload-1',
      ownerUid: 'citizen-1',
      bucket: 'demo-bucket',
      storagePath: STAGED,
      strippedAt: 1700000000000,
      mimeType: 'image/jpeg',
    })
  })

  it('strips all EXIF metadata including GPS from JPEG', async () => {
    const jpegWithExif = await redJpeg()
    expect((await sharp(jpegWithExif).metadata()).exif).toBeDefined()
    fileNamed(UPLOAD).download.mockResolvedValue([jpegWithExif])

    await onMediaFinalizeCore({
      bucket: bucket(),
      bucketName: 'b',
      objectName: UPLOAD,
      writePending: vi.fn(),
    })

    const savedBuffer = fileNamed(STAGED).save.mock.calls[0]?.[0]
    if (!savedBuffer) throw new Error('nothing was staged')
    expect((await sharp(savedBuffer).metadata()).exif).toBeUndefined()
  })

  it('leaves objects outside pending/ alone, including its own staged output', async () => {
    const writePending = vi.fn()
    for (const objectName of [STAGED, 'report_media/daet/r1/upload-1']) {
      const result = await onMediaFinalizeCore({
        bucket: bucket(),
        bucketName: 'b',
        objectName,
        writePending,
      })
      expect(result.status).toBe('ignored')
    }
    expect(files.size).toBe(0)
    expect(writePending).not.toHaveBeenCalled()
  })

  it('deletes an upload whose path does not name an owner and an upload ID', async () => {
    const writePending = vi.fn()
    const result = await onMediaFinalizeCore({
      bucket: bucket(),
      bucketName: 'b',
      objectName: 'pending/upload-1',
      writePending,
    })
    expect(result.status).toBe('rejected_path')
    expect(fileNamed('pending/upload-1').delete).toHaveBeenCalled()
    expect(fileNamed('pending/upload-1').download).not.toHaveBeenCalled()
    expect(writePending).not.toHaveBeenCalled()
  })
})
