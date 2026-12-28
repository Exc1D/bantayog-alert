import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { Saved } from './outbox'
import type { Photo } from './photos'

const server = vi.hoisted(() => ({ ask: vi.fn(), waiting: [] as Saved[] }))
vi.mock('../app/firebase', () => ({ functions: {} }))
vi.mock('firebase/functions', () => ({ httpsCallable: () => server.ask }))
vi.mock('./office', () => ({ outbox: { waiting: () => server.waiting } }))
vi.mock('@bantayog/shared-ui/image-compress', () => ({
  compressImage: (file: File) => Promise.resolve(file),
}))

const { dropPhoto, keepPhoto, keepSendingPhotos, releasePhoto, usePhotos } =
  await import('./photos')
const file = new File(['jpeg'], 'x.jpg', { type: 'image/jpeg' })
let left = (): Photo[] => []
const put = vi.fn()
let stop = () => undefined as unknown

beforeEach(() => {
  const { result } = renderHook(usePhotos)
  left = () => result.current
  server.waiting = []
  server.ask.mockReset().mockResolvedValue({ data: { uploadUrl: 'https://storage' } })
  put.mockReset().mockResolvedValue({ ok: true })
  vi.stubGlobal('fetch', put)
})
afterEach(() => {
  stop()
  left().forEach(({ id }) => {
    dropPhoto(id)
  })
})
const online = () => window.dispatchEvent(new Event('online'))

it('stays on the phone until the server has it', async () => {
  put.mockRejectedValueOnce(new Error('no signal'))
  stop = keepSendingPhotos('u')
  const id = keepPhoto('u', file)
  await waitFor(() => {
    expect(put).toHaveBeenCalledTimes(1)
  })
  expect(left()).toMatchObject([{ id, state: 'ready' }])
  await waitFor(() => {
    online()
    expect(left()).toEqual([])
  })
  expect(server.ask).toHaveBeenLastCalledWith(expect.objectContaining({ uploadId: id }))
})

it('goes after the words about it, and only once they tapped "send"', async () => {
  stop = keepSendingPhotos('u')
  const id = keepPhoto('u', file, 'draft')
  server.waiting = [
    {
      ...{ id: 's', uid: 'u', dispatchId: 'none', at: 1, heldUntil: 0 },
      update: { kind: 'answer', askId: 'a', words: '', text: '', photoUploadId: id },
    },
  ]
  releasePhoto(id)
  online()
  await Promise.resolve()
  expect(server.ask).not.toHaveBeenCalled()
  server.waiting = []
  await waitFor(() => {
    online()
    expect(left()).toEqual([])
  })
})

it('says so when the server will never take it', async () => {
  server.ask.mockRejectedValue(
    Object.assign(new Error('bad'), { code: 'functions/invalid-argument' }),
  )
  stop = keepSendingPhotos('u')
  const id = keepPhoto('u', file)
  await waitFor(() => {
    expect(left()).toMatchObject([{ id, state: 'lost' }])
  })
})
