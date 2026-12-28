import { expect, it, vi } from 'vitest'

const fire = vi.hoisted(() => ({ getDocsFromServer: vi.fn(), getDownloadURL: vi.fn() }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  getDocsFromServer: fire.getDocsFromServer,
}))
vi.mock('firebase/storage', () => ({
  getDownloadURL: fire.getDownloadURL,
  getStorage: vi.fn(),
  ref: vi.fn(),
}))

import { readPhotos } from './media-fetch'

const photos = (...paths: unknown[]) => {
  const docs = paths.map((storagePath, i) => ({
    id: `u${String(i)}`,
    data: () => ({ storagePath }),
  }))
  fire.getDocsFromServer.mockResolvedValue({ docs })
}
const read = () => readPhotos({} as never, 'r1')

it('leaves out a photo that is gone, and keeps the others', async () => {
  photos('a.jpg', undefined, 'b.jpg')
  fire.getDownloadURL
    .mockRejectedValueOnce(Object.assign(new Error(), { code: 'storage/object-not-found' }))
    .mockResolvedValueOnce('https://b')
  expect(await read()).toEqual([{ uploadId: 'u2', url: 'https://b' }])
})

it('does not hide that a photo could not be loaded', async () => {
  photos('a.jpg')
  fire.getDownloadURL.mockRejectedValueOnce(new Error('no line'))
  await expect(read()).rejects.toThrow('no line')
})
