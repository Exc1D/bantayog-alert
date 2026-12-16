import { beforeEach, describe, expect, it, vi } from 'vitest'

const writes = vi.hoisted(() => [] as string[])

vi.mock('localforage', () => {
  const make = (name: string) => {
    const data = new Map<string, unknown>()
    return {
      getItem: (key: string) => Promise.resolve(data.get(key) ?? null),
      setItem: (key: string, value: unknown) => {
        writes.push(name)
        data.set(key, value)
        return Promise.resolve(value)
      },
      removeItem: (key: string) => {
        data.delete(key)
        return Promise.resolve()
      },
      keys: () => Promise.resolve([...data.keys()]),
    }
  }
  return { default: { createInstance: ({ name }: { name: string }) => make(name) } }
})

import { _resetStorageCache, draftStore, type Draft } from './draft-store'

describe('draftStore.saveWithPhoto', () => {
  beforeEach(() => {
    writes.length = 0
    _resetStorageCache()
  })

  it('stores the photo before the draft, so the outbox never sees the draft without it', async () => {
    const draft = { id: 'd1', syncState: 'syncing', retryCount: 0 } as unknown as Draft
    await draftStore.saveWithPhoto(draft, new Blob(['x'], { type: 'image/jpeg' }))

    expect(writes).toEqual(['bantayog-photos', 'bantayog-drafts'])
  })
})
