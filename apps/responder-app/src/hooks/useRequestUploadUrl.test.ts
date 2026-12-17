import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const mockCallable = vi.hoisted(() => vi.fn())
const mockCompress = vi.hoisted(() => vi.fn())

vi.mock('../app/firebase', () => ({ functions: {} }))
vi.mock('firebase/functions', () => ({ httpsCallable: () => mockCallable }))
vi.mock('@bantayog/shared-ui/image-compress', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@bantayog/shared-ui/image-compress')>()),
  compressImage: mockCompress,
}))

import { InvalidImageTypeError } from '@bantayog/shared-ui/image-compress'
import { useRequestUploadUrl } from './useRequestUploadUrl'

const UPLOAD_ID = '11111111-1111-4111-8111-111111111111'

describe('useRequestUploadUrl', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    mockCallable.mockReset()
    mockCompress.mockReset()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    mockCallable.mockResolvedValue({ data: { uploadUrl: 'https://upload.example/x' } })
    fetchMock.mockResolvedValue({ ok: true, status: 200, statusText: 'OK' })
  })

  it('uploads the shrunken JPEG, not the full-size camera photo', async () => {
    const camera = new File([new Uint8Array(4_000_000)], 'IMG_0001.jpg', { type: 'image/jpeg' })
    const small = new Blob([new Uint8Array(300_000)], { type: 'image/jpeg' })
    mockCompress.mockResolvedValue(small)

    const { result } = renderHook(() => useRequestUploadUrl())
    await act(async () => {
      await result.current.upload(camera, UPLOAD_ID)
    })

    expect(mockCompress).toHaveBeenCalledWith(camera)
    expect(mockCallable).toHaveBeenCalledWith(
      expect.objectContaining({ mimeType: 'image/jpeg', sizeBytes: 300_000, uploadId: UPLOAD_ID }),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      'https://upload.example/x',
      expect.objectContaining({ body: small, headers: { 'Content-Type': 'image/jpeg' } }),
    )
  })

  it('says plainly when the phone saved the photo in a format it cannot send', async () => {
    const heic = new File(['x'], 'IMG_0002.heic', { type: 'image/heic' })
    mockCompress.mockRejectedValue(new InvalidImageTypeError('image/heic'))

    const { result } = renderHook(() => useRequestUploadUrl())
    let uploaded: string | undefined = 'not called'
    await act(async () => {
      uploaded = await result.current.upload(heic, UPLOAD_ID)
    })

    expect(uploaded).toBeUndefined()
    expect(mockCallable).not.toHaveBeenCalled()
    expect(result.current.error?.message).toMatch(/cannot send this photo format/i)
  })
})
