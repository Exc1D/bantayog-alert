import { useCallback, useEffect, useState } from 'react'

/**
 * What the office saw live is kept here, on this phone and nowhere else: it costs
 * nothing, and nobody can lose it for them. It is written in pieces of a few seconds,
 * so that a phone that dies in the water still has everything up to then.
 */
export interface Video {
  id: string
  uid: string
  at: number
  /** What and where, as the job said it. */
  what: string
  mimeType: string
  ms: number
  bytes: number
}

const DAY_MS = 24 * 60 * 60_000
/** People are in them on the worst day of their lives. They do not stay for ever. */
export const KEEP_DAYS = 7
/** The app itself needs room too, for the taps and photos that wait for signal. */
const LEAVE_BYTES = 300_000_000

let opening: Promise<IDBDatabase> | undefined
const listeners = new Set<() => void>()
const changed = () => {
  listeners.forEach((listener) => {
    listener()
  })
}

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result)
    }
    request.onerror = () => {
      reject(request.error ?? new Error('the phone could not read or save it'))
    }
  })

function open(): Promise<IDBDatabase> {
  if (opening) return opening
  const request = indexedDB.open('bantayog_videos', 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore('videos', { keyPath: 'id' })
    request.result.createObjectStore('parts')
  }
  opening = done(request).catch((err: unknown) => {
    opening = undefined
    throw err
  })
  return opening
}

async function store(name: 'videos' | 'parts', mode: IDBTransactionMode) {
  return (await open()).transaction(name, mode).objectStore(name)
}
/** All pieces of one video, in order. */
const partsOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity])

export async function saveVideo(video: Video): Promise<void> {
  await done((await store('videos', 'readwrite')).put(video))
  changed()
}

export async function savePart(id: string, n: number, part: Blob): Promise<void> {
  await done((await store('parts', 'readwrite')).put(part, [id, n]))
}

export async function fileOf({ id, mimeType }: Video): Promise<Blob> {
  const parts = await done((await store('parts', 'readonly')).getAll(partsOf(id)))
  return new Blob(parts as Blob[], { type: mimeType })
}

export async function dropVideo(id: string): Promise<void> {
  await done((await store('videos', 'readwrite')).delete(id))
  await done((await store('parts', 'readwrite')).delete(partsOf(id)))
  changed()
}

async function all(): Promise<Video[]> {
  const videos = (await done((await store('videos', 'readonly')).getAll())) as Video[]
  return videos.sort((a, b) => b.at - a.at)
}

export async function dropOldVideos(now = Date.now()): Promise<void> {
  const old = (await all()).filter(({ at }) => now - at > KEEP_DAYS * DAY_MS)
  for (const { id } of old) await dropVideo(id)
}

export async function isPhoneFull(): Promise<boolean> {
  const storage = navigator.storage as StorageManager | undefined
  const { quota = Infinity, usage = 0 } = (await storage?.estimate()) ?? {}
  return quota - usage < LEAVE_BYTES
}

/** Only their own: the next person on this phone was not there. */
export function useVideos(uid: string): Video[] {
  const [videos, setVideos] = useState<Video[]>([])
  const read = useCallback(() => {
    all()
      .then((found) => {
        setVideos(found.filter((one) => one.uid === uid))
      })
      .catch((err: unknown) => {
        console.error('[videos] cannot read them', err)
      })
  }, [uid])
  useEffect(() => {
    read()
    listeners.add(read)
    return () => {
      listeners.delete(read)
    }
  }, [read])
  return videos
}
