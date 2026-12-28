import { useSyncExternalStore } from 'react'
import { httpsCallable } from 'firebase/functions'
import { compressImage } from '@bantayog/shared-ui/image-compress'
import { functions } from '../app/firebase'
import { recall, remember } from '../lib/remember'
import { outbox } from './office'

// fallow-ignore-file security-sink

/**
 * Photos for the office. A photo is a hundred times bigger than the words about it, so
 * the words go first and name it, and the server puts the two together. It is kept on
 * the phone until the server has it: nobody has to stand still and wait.
 */
export interface Photo {
  id: string
  uid: string
  at: number
  /** ready: it may go. draft: they have not tapped "send". lost: it can never get there. */
  state: 'draft' | 'ready' | 'lost'
}

const LIST = 'photos'
const FILES = 'bantayog_photos'
const pathOf = (id: string) => `/photo/${id}`
/** Nobody comes back to what they began to tell this long ago. */
const DRAFT_MS = 60 * 60_000
/** Half a megabyte on the slowest line that still works. */
const PATIENCE_MS = 120_000

/** Also for a phone that cannot keep files: there it goes out while the app stays open. */
const inMemory = new Map<string, Blob>()
const listeners = new Set<() => void>()
let list = (recall(LIST) ?? []) as Photo[]

function change(edit: (list: Photo[]) => Photo[]) {
  list = edit(list)
  remember(LIST, list)
  listeners.forEach((listener) => {
    listener()
  })
}

const mark = (id: string, state: Photo['state']) => {
  change((all) => all.map((one) => (one.id === id ? { ...one, state } : one)))
}

const files = () => ('caches' in window ? caches.open(FILES) : null)

async function keepFile(id: string, file: File) {
  // From 4–10 MB to about 0.5: that gets through a busy network. It also turns
  // HEIC, which the server refuses, into JPEG.
  const cache = await files()
  const isDropped = () => !list.some((one) => one.id === id)
  // First as it is: the app can be closed while it is made smaller.
  await cache?.put(pathOf(id), new Response(file))
  const photo = await compressImage(file)
  if (isDropped()) {
    await cache?.delete(pathOf(id))
    return
  }
  inMemory.set(id, photo)
  await cache?.put(pathOf(id), new Response(photo))
}

export function dropPhoto(id: string): void {
  change((all) => all.filter((one) => one.id !== id))
  inMemory.delete(id)
  files()
    ?.then((cache) => cache.delete(pathOf(id)))
    .catch((err: unknown) => {
      console.warn('[photo] still on this phone', err)
    })
}

/** Gives back the name of the photo at once, for the words that go first. */
export function keepPhoto(uid: string, file: File, state: 'draft' | 'ready' = 'ready'): string {
  const id = crypto.randomUUID()
  inMemory.set(id, file)
  change((all) => [...all, { id, uid, state, at: Date.now() }])
  keepFile(id, file).catch((err: unknown) => {
    // It is still in memory, and is sent as it is.
    console.warn('[photo] not kept on this phone', err)
  })
  return id
}

export const releasePhoto = (id: string): void => {
  mark(id, 'ready')
}

async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function upload(id: string, photo: Blob): Promise<void> {
  const ask = httpsCallable<object, { uploadUrl: string }>(functions, 'requestUploadUrl')
  const { data } = await ask({
    ...{ mimeType: photo.type, sizeBytes: photo.size, uploadId: id },
    sha256: await sha256Hex(photo),
  })
  const response = await fetch(data.uploadUrl, {
    ...{ method: 'PUT', body: photo, headers: { 'Content-Type': photo.type } },
    signal: AbortSignal.timeout(PATIENCE_MS),
  })
  if (!response.ok) throw new Error(`upload failed: ${String(response.status)}`)
}

async function fileOf(id: string): Promise<Blob | undefined> {
  return inMemory.get(id) ?? (await (await (await files())?.match(pathOf(id)))?.blob())
}

/** Trying again would bring the same answer. */
const NEVER = ['functions/invalid-argument', 'functions/permission-denied']

async function sendOne({ id }: Photo): Promise<void> {
  try {
    const file = await fileOf(id)
    if (!file) {
      mark(id, 'lost')
      return
    }
    await upload(id, file)
    dropPhoto(id)
  } catch (err) {
    console.warn('[photo] not sent yet', err)
    if (NEVER.includes(String((err as { code?: unknown } | null)?.code))) mark(id, 'lost')
  }
}

/** The words go first, and while they can be taken back the photo can be too. */
const isNamedByWaiting = (uid: string, id: string) =>
  outbox.waiting(uid).some(({ update }) => {
    const { photoUploadId } =
      update.kind === 'report' ? update.seen : (update as { photoUploadId?: string })
    return photoUploadId === id
  })

const AGAIN_MS = [2_000, 8_000, 20_000, 60_000]

/** One after the other, now and every time there is a new chance. Returns a stop. */
export function keepSendingPhotos(uid: string): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let tries = 0
  let isBusy = false
  let isStopped = false

  const ready = () => list.filter((one) => one.uid === uid && one.state === 'ready')

  async function go() {
    clearTimeout(timer)
    if (isBusy || isStopped) return
    isBusy = true
    tries += 1
    for (const photo of ready()) {
      if (!isNamedByWaiting(uid, photo.id)) await sendOne(photo)
    }
    isBusy = false
    if (ready().length > 0) plan()
  }
  function plan() {
    clearTimeout(timer)
    if (!isStopped) timer = setTimeout(() => void go(), AGAIN_MS[Math.min(tries, 4) - 1] ?? 0)
  }
  function goNow() {
    tries = 0
    void go()
  }

  for (const { id, at, state } of list) {
    if (state === 'draft' && Date.now() - at > DRAFT_MS) dropPhoto(id)
  }
  let known = ready().length
  const onChange = () => {
    if (ready().length > known) goNow()
    known = ready().length
  }
  listeners.add(onChange)
  window.addEventListener('online', goNow)
  document.addEventListener('visibilitychange', goNow)
  goNow()
  return () => {
    isStopped = true
    clearTimeout(timer)
    listeners.delete(onChange)
    window.removeEventListener('online', goNow)
    document.removeEventListener('visibilitychange', goNow)
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
/** What is still on this phone. */
export const usePhotos = (): Photo[] => useSyncExternalStore(subscribe, () => list)
